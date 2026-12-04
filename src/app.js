// -----------------------------------------------------------------------------
// The ComfyUI integration: every handler, registered on a Gladys client.
//
//   - the WebSocket of the server (/ws) says when the queue changes (status,
//     broadcast to every client) and how far the runs Gladys queued are
//     (execution_start, progress, execution_success…); a clock every 15 s
//     reconnects it with a backoff and reads the queue when it is down;
//   - when the queue changes, the last finished runs are read (/history) and
//     each new one is handled once (the ids are kept in /data): its small
//     JPEG becomes the camera image of the device, the widgets and the
//     history show it, and the scene triggers fire — except for the runs a
//     scene asked for (no loop through the integration);
//   - "generate an image": the built-in text-to-image workflow, or one of the
//     user's own workflows (text and seed put in, a preview branch added),
//     queued with an id Gladys chose; the scene action waits for the image
//     up to 105 s;
//   - one device (device.js), three widgets (widgets.js), three scene
//     actions and two triggers (events.js), one configuration button.
//
// Transport: local (the ComfyUI server of the network). index.js only creates
// the SDK client; the tests drive this module with the fake Gladys of the SDK,
// a fake API and a fake WebSocket.
// -----------------------------------------------------------------------------

import { randomUUID } from 'node:crypto';
import { logger as sdkLogger } from '@gladysassistant/integration-sdk';
import {
  normalizeConfig,
  readLanguage,
  guessLanguage,
  resolveTimezone,
  INTERNAL_KEYS,
  AUTO_LANGUAGE,
  BUILT_IN,
} from './config.js';
import {
  builtInWorkflow,
  parseWorkflow,
  prepareWorkflow,
  addPreviewBranch,
  imagesOf,
  outcomeOf,
  promptTextOf,
  describePromptError,
  randomSeed,
  readSeed,
} from './workflow.js';
import { createComfyApi, AuthError, ApiError, UnreachableError } from './comfyui-api.js';
import { buildDevice, buildStates, idsOf, discoverySignature, FEATURE_KEYS } from './device.js';
import { TRIGGERS, SCENE_ACTIONS, SOURCES, ACTION_WAIT_MS, eventOf } from './events.js';
import {
  WIDGETS,
  WIDGET_ACTIONS,
  imageKey,
  buildImageWidget,
  buildHistoryWidget,
  buildServerWidget,
} from './widgets.js';
import { createState, DEFAULT_PATH } from './state.js';
import { t, all, isLanguage } from './i18n.js';

const ACTIONS = { TEST: 'test_connection' };
// The clock: reconnection, queue when the socket is down, stats.
const TICK_MS = 15 * 1000;
// Reconnection of the socket: 5 s, doubled up to 5 minutes.
const RECONNECT_MIN_MS = 5 * 1000;
const RECONNECT_MAX_MS = 5 * 60 * 1000;
// A refused access token is tried again this often (or when it changes).
const REFUSED_RETRY_MS = 5 * 60 * 1000;
// The memory figures of the server are read again this often.
const STATS_MS = 5 * 60 * 1000;
// The finished runs read at each change of the queue.
const HISTORY_ITEMS = 20;
// A run Gladys queued is forgotten after this delay (deleted from the queue).
const PENDING_MS = 2 * 60 * 60 * 1000;
// The camera image: ≤ 150 KB of base64, so ≤ 110 000 bytes of JPEG.
const MAX_JPEG_BYTES = 110 * 1000;
const JPEG_QUALITIES = [85, 70, 55, 40, 30, 20];
// The text of a run (CLIP reads 77 tokens; long LLM-style prompts are fine).
const MAX_PROMPT = 4000;
// requestWidgetRefresh: at most once every 10 s per widget.
const WIDGET_REFRESH_GAP_MS = 10 * 1000;
// publishChangedStates also re-sends an unchanged value this old.
const HEARTBEAT_MS = 30 * 60 * 1000;

const GB = 1024 ** 3;

/**
 * @description The figures the widgets show, from /system_stats.
 * @param {object} raw - The answer.
 * @returns {object} `{ version, ramFree, ramTotal, device }`.
 */
function parseStats(raw) {
  const system = raw?.system ?? {};
  const device = Array.isArray(raw?.devices) ? raw.devices[0] : null;
  const number = (value) => (Number.isFinite(Number(value)) ? Number(value) : null);
  return {
    version: typeof system.comfyui_version === 'string' ? system.comfyui_version : null,
    ramFree: number(system.ram_free),
    ramTotal: number(system.ram_total),
    device: device
      ? {
          // "cuda:0 NVIDIA GeForce RTX 4070 : cudaMallocAsync" → the card only.
          name:
            typeof device.name === 'string'
              ? device.name
                  .replace(/^[a-z]+:\d+\s*/i, '')
                  .replace(/\s+:\s+\S+$/, '')
                  .trim() || null
              : null,
          type: typeof device.type === 'string' ? device.type : null,
          vramFree: device.type === 'cpu' ? null : number(device.vram_free),
          vramTotal: device.type === 'cpu' ? null : number(device.vram_total),
        }
      : null,
  };
}

/**
 * @description Register every handler of the integration on a Gladys client.
 * @param {object} gladys - A GladysIntegration (or the fake Gladys of the SDK).
 * @param {object} [options] - Options.
 * @param {object} [options.api] - A ComfyUI client (tests).
 * @param {Function} [options.now] - `() => ms` (tests).
 * @param {string|null} [options.statePath] - File of the state (null: memory).
 * @param {number} [options.tickMs] - Clock period, 0 for none (tests).
 * @param {string} [options.timezone] - IANA timezone (language guess).
 * @param {Function} [options.newId] - `() => uuid` (tests).
 * @param {Function} [options.random] - `() => [0, 1)` (seeds, tests).
 * @param {number} [options.actionWaitMs] - How long the scene action waits (tests).
 * @param {object} [options.logger] - Logger.
 * @returns {object} Handles for the tests.
 */
function createApp(
  gladys,
  {
    api = createComfyApi(),
    now = () => Date.now(),
    statePath = DEFAULT_PATH,
    tickMs = TICK_MS,
    timezone = resolveTimezone(),
    newId = randomUUID,
    random = Math.random,
    actionWaitMs = ACTION_WAIT_MS,
    logger = sdkLogger,
  } = {},
) {
  const state = createState({ path: statePath, logger });
  const clientId = `gladys-${newId()}`;
  let config = normalizeConfig({});
  let language = null;
  // unknown, ok, offline, unconfigured, refused
  let connection = 'unknown';
  let connectionDetail = null;
  let stats = null;
  let statsAt = 0;
  let queue = 0;
  // The run in progress: { id, progress (0-1 or null) }.
  let current = null;
  let lastSeenAt = 0;
  let lastDuration = null;
  let lastDiscovery = null;
  let lastStatus = null;
  let socket = null;
  let socketOpen = false;
  let reconnectDelay = RECONNECT_MIN_MS;
  let nextConnectAt = 0;
  let generation = 0;
  let scaleInputs;
  let syncing = null;
  let syncAgain = false;
  let timer = null;
  let running = Promise.resolve();
  // Runs Gladys queued: id -> { source, prompt, workflow, workflowName, seed, createdAt }.
  const pending = new Map();
  // Who waits for a run: id -> [resolve].
  const waiters = new Map();
  const widgetRefreshedAt = new Map();

  const textLanguage = () =>
    config.language !== AUTO_LANGUAGE ? config.language : (language ?? guessLanguage(timezone));
  const deviceId = () => idsOf(gladys).device;
  const isCreated = () =>
    (gladys.devices ?? []).some((device) => device.external_id === deviceId());
  const hostOf = () => {
    try {
      return new URL(api.baseUrl()).host;
    } catch {
      return '';
    }
  };
  const deviceModel = () => ({
    status: connection === 'ok' ? (current || queue > 0 ? 'running' : 'idle') : connection,
    queue,
    lastDuration,
  });
  const lastImageRun = () =>
    state.runs().find((run) => run.hasImage && state.image(run.id)) ?? null;

  /**
   * @description The workflows offered in the forms: the built-in one, then
   * the user's valid ones.
   * @returns {Array<{value: string, label: object}>} The workflows (multi-language labels).
   */
  function offeredWorkflows() {
    return [
      { value: BUILT_IN, label: all('workflowBuiltIn') },
      ...config.workflows
        .filter((item) => parseWorkflow(item.source).ok)
        .map((item) => ({ value: item.slot, label: all(() => item.name) })),
    ];
  }

  /**
   * @description The name of a workflow.
   * @param {string} value - built_in or a slot.
   * @param {string} lang - The language.
   * @returns {string} The name.
   */
  function workflowName(value, lang = textLanguage()) {
    if (value === BUILT_IN) return t('workflowBuiltIn', lang);
    return config.workflows.find((item) => item.slot === value)?.name ?? '';
  }

  // --- Publishing ---------------------------------------------------------------

  /** @description Offer the server device on the Discovery screen. */
  async function publishDiscovery({ force = false } = {}) {
    if (!gladys.connected || !api.hasServer()) return;
    const model = { host: hostOf(), version: stats?.version ?? null };
    const signature = discoverySignature(gladys, model, textLanguage());
    if (!force && signature === lastDiscovery) return;
    try {
      await gladys.publishDiscoveredDevices([buildDevice(gladys, model, textLanguage())]);
      lastDiscovery = signature;
    } catch (err) {
      logger.error('Unable to publish the discovered device', err);
    }
  }

  /** @description Publish the changed states of the device, once created. */
  async function publishStates() {
    if (!gladys.connected || !isCreated()) return;
    const states = buildStates(gladys, deviceModel(), textLanguage());
    if (states.length === 0) return;
    try {
      await gladys.publishChangedStates(states, { heartbeat: HEARTBEAT_MS });
    } catch (err) {
      logger.error('Unable to publish the states', err);
    }
  }

  /**
   * @description Show an image on the camera feature.
   * @param {Buffer} jpeg - The JPEG.
   */
  async function publishCamera(jpeg) {
    if (!gladys.connected || !isCreated() || !jpeg) return;
    try {
      await gladys.publishCameraImage(
        idsOf(gladys).feature('image'),
        `image/jpg;base64,${jpeg.toString('base64')}`,
      );
    } catch (err) {
      logger.warn(`Unable to publish the camera image: ${err.message}`);
    }
  }

  /**
   * @description Ask Gladys to fetch the widgets again (10 s apart at least).
   * @param {string[]} [keys] - The widgets.
   */
  function refreshWidgets(keys = Object.values(WIDGETS)) {
    if (!gladys.connected) return;
    keys.forEach((key) => {
      const last = widgetRefreshedAt.get(key) ?? -Infinity;
      if (now() - last < WIDGET_REFRESH_GAP_MS) return;
      widgetRefreshedAt.set(key, now());
      try {
        gladys.requestWidgetRefresh(key);
      } catch (err) {
        logger.warn(`Unable to refresh the widget ${key}: ${err.message}`);
      }
    });
  }

  /**
   * @description The message of the current connection state.
   * @returns {{connected: boolean, message: object}|null} The status (null: unknown yet).
   */
  function statusMessage() {
    if (connection === 'unconfigured')
      return { connected: false, message: all('statusUnconfigured') };
    if (connection === 'refused') return { connected: false, message: all('statusRefused') };
    if (connection === 'offline') {
      return {
        connected: false,
        message: all('statusOffline', { host: hostOf(), error: connectionDetail ?? 'network' }),
      };
    }
    if (connection === 'ok') {
      return {
        connected: true,
        message: all((lang) =>
          t('statusOk', lang, {
            host: hostOf(),
            version: stats?.version ?? '?',
            device: stats?.device?.name ?? t('deviceUnknown', lang),
          }),
        ),
      };
    }
    return null;
  }

  /** @description Show the state of the connection in the Configuration screen. */
  async function reportStatus() {
    const status = statusMessage();
    if (!status) return;
    const signature = JSON.stringify(status);
    if (!gladys.connected || signature === lastStatus) return;
    lastStatus = signature;
    try {
      await gladys.setConnectionStatus(status.connected, status.message);
    } catch (err) {
      lastStatus = null;
      logger.error('Unable to report the status', err);
    }
  }

  /**
   * @description Fire a scene event; a refusal is logged, never thrown.
   * @param {string} key - The trigger.
   * @param {object} data - Its data.
   */
  async function fire(key, data) {
    try {
      await gladys.publishSceneEvent(key, data);
    } catch (err) {
      logger.warn(`Scene event ${key} refused: ${err.message}`);
    }
  }

  /**
   * @description Change the connection state and tell everyone.
   * @param {string} next - The state.
   * @param {string|null} [detail] - Why (offline).
   */
  async function setConnection(next, detail = null) {
    const changed = next !== connection || detail !== connectionDetail;
    connection = next;
    connectionDetail = detail;
    if (next !== 'ok') current = null;
    if (!changed) return;
    await reportStatus();
    await publishStates();
    refreshWidgets();
  }

  /**
   * @description Record a failure of the server.
   * @param {Error} err - The error.
   */
  async function handleError(err) {
    if (err instanceof AuthError) {
      nextConnectAt = now() + REFUSED_RETRY_MS;
      logger.warn(err.message);
      await setConnection('refused');
    } else if (err instanceof UnreachableError) {
      await setConnection('offline', err.message.replace(/^ComfyUI unreachable \(|\)$/g, ''));
    } else {
      logger.warn(`ComfyUI request failed: ${err.message}`);
      await setConnection('offline', err instanceof ApiError ? `HTTP ${err.status}` : 'error');
    }
  }

  // --- Images ---------------------------------------------------------------------

  /**
   * @description The JPEG of an image, small enough for a camera image.
   * @param {object} image - `{ filename, subfolder, type }`.
   * @returns {Promise<Buffer|null>} The JPEG, or null when even the lowest
   *   quality is too large (an image of several megapixels without preview).
   */
  async function fetchJpeg(image) {
    for (const quality of JPEG_QUALITIES) {
      const jpeg = await api.jpeg(image, quality);
      if (jpeg.length <= MAX_JPEG_BYTES) return jpeg;
    }
    logger.warn(`The image ${image.filename} stays above ${MAX_JPEG_BYTES} bytes as JPEG`);
    return null;
  }

  // --- Finished runs ----------------------------------------------------------------

  /**
   * @description Wake who waits for a run.
   * @param {string} id - The run.
   * @param {object} run - Its record.
   */
  function settle(id, run) {
    const list = waiters.get(id) ?? [];
    waiters.delete(id);
    list.forEach((resolve) => resolve(run));
  }

  /**
   * @description Handle one new finished run.
   * @param {string} id - The run.
   * @param {object} entry - Its history entry.
   * @returns {Promise<object|null>} The record (null: ignored).
   */
  async function handleRun(id, entry) {
    const outcome = outcomeOf(entry);
    if (outcome.status === 'running') return null;
    const own = pending.get(id) ?? null;
    if (!own && !config.followAll) return null;
    pending.delete(id);
    const run = {
      id,
      source: own?.source ?? SOURCES.COMFYUI,
      prompt: own?.prompt ?? promptTextOf(entry),
      workflow: own?.workflow ?? '',
      workflowName: own?.workflowName ?? '',
      seed: own?.seed ?? null,
      createdAt: own?.createdAt ?? outcome.startedAt ?? now(),
      endedAt: outcome.endedAt ?? now(),
      status: outcome.status,
      duration: outcome.duration,
      error: outcome.error,
      nodeType: outcome.nodeType,
      hasImage: false,
      output: null,
      imageUrl: '',
    };
    if (outcome.status === 'success') {
      const images = imagesOf(entry);
      if (images.output) {
        run.output = images.output;
        run.imageUrl = api.viewUrl(images.output);
      }
      if (images.preview) {
        try {
          const jpeg = await fetchJpeg(images.preview);
          if (jpeg) {
            state.saveImage(id, jpeg);
            run.hasImage = true;
            await publishCamera(jpeg);
          }
        } catch (err) {
          logger.warn(`Unable to read the image of ${id}: ${err.message}`);
        }
      }
      if (Number.isFinite(outcome.duration)) lastDuration = outcome.duration;
    }
    state.saveRun(run);
    logger.info(
      `Run ${id} ${run.status} (${run.source}${run.duration ? `, ${run.duration} s` : ''})`,
    );
    return run;
  }

  /**
   * @description Read the last finished runs and handle the new ones (one
   * reading at a time; a change during a reading reads again after it).
   * @returns {Promise<void>} Done.
   */
  function syncHistory() {
    if (syncing) {
      syncAgain = true;
      return syncing;
    }
    syncing = (async () => {
      do {
        syncAgain = false;
        let history;
        try {
          history = await api.history(HISTORY_ITEMS);
        } catch (err) {
          await handleError(err);
          return;
        }
        const ids = Object.keys(history ?? {});
        if (!state.isReady()) {
          // The baseline: the runs before the first start never fire.
          state.markSeen(ids.filter((id) => !pending.has(id)));
        }
        let changed = false;
        for (const id of ids) {
          if (state.hasSeen(id)) continue;
          const run = await handleRun(id, history[id]);
          state.markSeen([id]);
          if (!run) continue;
          changed = true;
          if (current?.id === id) current = null;
          const event = eventOf(run);
          if (event) await fire(event.key, event.data);
          settle(id, run);
        }
        for (const [id, own] of pending) {
          if (now() - own.createdAt > PENDING_MS) pending.delete(id);
        }
        state.save();
        if (changed) {
          await publishStates();
          refreshWidgets();
        }
      } while (syncAgain);
    })().finally(() => {
      syncing = null;
    });
    return syncing;
  }

  /**
   * @description Read the queue (size, run in progress).
   * @returns {Promise<boolean>} Read.
   */
  async function readQueue() {
    try {
      const answer = await api.queue();
      const runningList = Array.isArray(answer?.queue_running) ? answer.queue_running : [];
      const pendingList = Array.isArray(answer?.queue_pending) ? answer.queue_pending : [];
      const size = runningList.length + pendingList.length;
      const runningId = typeof runningList[0]?.[1] === 'string' ? runningList[0][1] : null;
      const before = JSON.stringify([queue, current?.id ?? null]);
      queue = size;
      if (!runningId) current = null;
      else if (current?.id !== runningId) current = { id: runningId, progress: null };
      lastSeenAt = now();
      if (JSON.stringify([queue, current?.id ?? null]) !== before) {
        await publishStates();
        refreshWidgets([WIDGETS.IMAGE, WIDGETS.SERVER]);
      }
      return true;
    } catch (err) {
      await handleError(err);
      return false;
    }
  }

  /** @description Read the version and the memory figures. */
  async function readStats() {
    try {
      stats = parseStats(await api.systemStats());
      statsAt = now();
      lastSeenAt = now();
      return true;
    } catch (err) {
      await handleError(err);
      return false;
    }
  }

  // --- WebSocket ---------------------------------------------------------------------

  /** @description Close the socket (no reconnection until the clock). */
  function closeSocket() {
    const old = socket;
    socket = null;
    socketOpen = false;
    generation += 1;
    try {
      old?.close();
    } catch {
      // already closed
    }
  }

  /**
   * @description A message of the socket.
   * @param {object} message - `{ type, data }`.
   */
  async function onSocketMessage(message) {
    const data = message?.data ?? {};
    lastSeenAt = now();
    switch (message?.type) {
      case 'status': {
        const remaining = Number(data.status?.exec_info?.queue_remaining);
        if (Number.isFinite(remaining) && remaining !== queue) {
          queue = remaining;
          if (remaining === 0) current = null;
          await publishStates();
          refreshWidgets([WIDGETS.IMAGE, WIDGETS.SERVER]);
        }
        await syncHistory();
        break;
      }
      case 'execution_start':
        if (typeof data.prompt_id === 'string') {
          current = { id: data.prompt_id, progress: null };
          await publishStates();
          refreshWidgets([WIDGETS.IMAGE, WIDGETS.SERVER]);
        }
        break;
      case 'progress': {
        const value = Number(data.value);
        const max = Number(data.max);
        if (typeof data.prompt_id === 'string' && max > 0 && Number.isFinite(value)) {
          current = { id: data.prompt_id, progress: Math.min(1, Math.max(0, value / max)) };
          refreshWidgets([WIDGETS.IMAGE]);
        }
        break;
      }
      case 'execution_success':
      case 'execution_error':
      case 'execution_interrupted':
        await syncHistory();
        break;
      default:
        break;
    }
  }

  /** @description Open the socket of the server. */
  function openSocket() {
    closeSocket();
    const mine = generation;
    let ws;
    try {
      ws = api.openSocket(clientId);
    } catch (err) {
      logger.warn(`Unable to open the ComfyUI socket: ${err.message}`);
      return;
    }
    socket = ws;
    ws.addEventListener('open', () => {
      if (mine !== generation) return;
      socketOpen = true;
      reconnectDelay = RECONNECT_MIN_MS;
      logger.info(`Connected to the ComfyUI socket of ${hostOf()}`);
      running = (async () => {
        await readStats();
        if (connection === 'offline' || connection === 'unknown') await setConnection('ok');
        await readQueue();
        await publishDiscovery();
        await syncHistory();
      })().catch((err) => logger.error('Socket start failed', err));
    });
    ws.addEventListener('message', (event) => {
      if (mine !== generation || typeof event.data !== 'string') return;
      let message;
      try {
        message = JSON.parse(event.data);
      } catch {
        return;
      }
      running = onSocketMessage(message).catch((err) => logger.error('Socket message failed', err));
    });
    ws.addEventListener('close', () => {
      if (mine !== generation) return;
      const wasOpen = socketOpen;
      socket = null;
      socketOpen = false;
      nextConnectAt = now() + reconnectDelay;
      reconnectDelay = Math.min(RECONNECT_MAX_MS, reconnectDelay * 2);
      if (wasOpen) logger.warn('The ComfyUI socket closed');
    });
    ws.addEventListener('error', () => {
      // A close follows; the clock decides the next attempt.
    });
  }

  /**
   * @description Reach the server: version, queue, runs, then the socket.
   * @returns {Promise<boolean>} Reached.
   */
  async function connect() {
    nextConnectAt = now() + reconnectDelay;
    if (!api.hasServer()) {
      closeSocket();
      await setConnection('unconfigured');
      return false;
    }
    if (!(await readStats())) {
      reconnectDelay = Math.min(RECONNECT_MAX_MS, reconnectDelay * 2);
      return false;
    }
    await setConnection('ok');
    await readQueue();
    await publishDiscovery();
    await syncHistory();
    openSocket();
    return true;
  }

  /** @description The clock: reconnection, queue without socket, stats. */
  async function tick() {
    if (!gladys.connected || !api.hasServer()) return;
    if (!socket && now() >= nextConnectAt) {
      await connect();
      return;
    }
    if (!socketOpen && connection === 'ok') {
      if (await readQueue()) await syncHistory();
    }
    if (connection === 'ok' && now() - statsAt >= STATS_MS) {
      await readStats();
      await publishDiscovery();
      refreshWidgets([WIDGETS.SERVER]);
    }
  }

  // --- Generation ------------------------------------------------------------------

  /**
   * @description The inputs of ImageScaleToTotalPixels on this server (read
   * once; null when the node is missing).
   * @returns {Promise<object|null>} The inputs.
   */
  async function previewScaleInputs() {
    if (scaleInputs !== undefined) return scaleInputs;
    try {
      scaleInputs = await api.nodeInputs('ImageScaleToTotalPixels');
    } catch (err) {
      if (err instanceof AuthError || err instanceof UnreachableError) throw err;
      scaleInputs = null;
    }
    return scaleInputs;
  }

  /**
   * @description Queue an image.
   * @param {object} fields - `{ prompt, negative_prompt, workflow, seed }`.
   * @param {string} source - scene or widget.
   * @returns {Promise<object>} The pending run `{ id, seed, ... }`.
   */
  async function generate(fields, source) {
    const prompt = String(fields.prompt ?? '')
      .trim()
      .slice(0, MAX_PROMPT);
    if (!prompt) throw new Error('The text of the image is empty');
    if (!api.hasServer()) throw new Error('ComfyUI is not configured');
    const choice = String(fields.workflow ?? BUILT_IN) || BUILT_IN;
    const negative =
      fields.negative_prompt === undefined ||
      fields.negative_prompt === null ||
      fields.negative_prompt === ''
        ? config.negativePrompt
        : String(fields.negative_prompt).slice(0, MAX_PROMPT);
    const seed = readSeed(fields.seed) ?? randomSeed(random);

    let workflow;
    if (choice === BUILT_IN) {
      let checkpoint = config.checkpoint;
      if (!checkpoint) {
        checkpoint = (await api.checkpoints())[0] ?? '';
        if (!checkpoint)
          throw new Error('No checkpoint in models/checkpoints of the ComfyUI server');
      }
      workflow = builtInWorkflow({
        checkpoint,
        prompt,
        negative,
        seed,
        width: config.width,
        height: config.height,
        steps: config.steps,
        cfg: config.cfg,
        sampler: config.sampler,
        scheduler: config.scheduler,
      });
    } else {
      const slot = config.workflows.find((item) => item.slot === choice);
      if (!slot) throw new Error(`Unknown workflow "${choice.slice(0, 20)}"`);
      const parsed = parseWorkflow(slot.source);
      if (!parsed.ok) throw new Error(`${slot.name}: ${t(`workflowError_${parsed.error}`, 'en')}`);
      const prepared = prepareWorkflow(parsed.workflow, { prompt, negative, seed });
      if (prepared.prompts === 0)
        throw new Error(`${slot.name}: ${t('workflowError_no_prompt', 'en')}`);
      workflow = prepared.workflow;
    }
    workflow = addPreviewBranch(workflow, await previewScaleInputs()).workflow;

    // Known as ours BEFORE it is queued: a fast run can finish (and its
    // events arrive) before the answer of POST /prompt.
    const run = {
      id: newId(),
      source,
      prompt,
      workflow: choice,
      workflowName: workflowName(choice),
      seed,
      createdAt: now(),
    };
    pending.set(run.id, run);
    let queued;
    try {
      queued = await api.queuePrompt(workflow, { clientId, promptId: run.id });
    } catch (err) {
      pending.delete(run.id);
      if (err instanceof ApiError && err.status === 400) {
        throw new Error(describePromptError(err.body), { cause: err });
      }
      if (err instanceof AuthError || err instanceof UnreachableError) await handleError(err);
      throw err;
    }
    // An older ComfyUI chooses the id itself.
    if (queued.promptId !== run.id) {
      pending.delete(run.id);
      run.id = queued.promptId;
      pending.set(run.id, run);
    }
    state.setLast({ prompt, workflow: choice });
    state.save();
    queue = Math.max(queue, 1);
    await publishStates();
    refreshWidgets([WIDGETS.IMAGE, WIDGETS.SERVER]);
    logger.info(`Queued run ${run.id} (${source}, ${choice})`);
    return run;
  }

  /**
   * @description Wait for a run to finish.
   * @param {string} id - The run.
   * @param {number} ms - At most.
   * @returns {Promise<object|null>} Its record, or null on timeout.
   */
  function waitFor(id, ms) {
    const done = state.run(id);
    if (done && state.hasSeen(id)) return Promise.resolve(done);
    return new Promise((resolve) => {
      const list = waiters.get(id) ?? [];
      const timeout = setTimeout(() => {
        const rest = (waiters.get(id) ?? []).filter((item) => item !== finish);
        if (rest.length) waiters.set(id, rest);
        else waiters.delete(id);
        resolve(null);
      }, ms);
      const finish = (run) => {
        clearTimeout(timeout);
        resolve(run);
      };
      list.push(finish);
      waiters.set(id, list);
    });
  }

  // --- Scene actions ----------------------------------------------------------------

  gladys.onSceneAction(SCENE_ACTIONS.GENERATE, async (fields = {}) => {
    const queued = await generate(fields, SOURCES.SCENE);
    if (fields.wait === false) return { run_id: queued.id, status: 'queued', seed: queued.seed };
    const run = await waitFor(queued.id, actionWaitMs);
    if (!run) return { run_id: queued.id, status: 'queued', seed: queued.seed };
    if (run.status !== 'success') throw new Error(`ComfyUI: ${run.error ?? run.status}`);
    return {
      run_id: run.id,
      status: 'done',
      seed: queued.seed,
      duration_seconds: run.duration ?? 0,
      image_url: run.imageUrl ?? '',
    };
  });

  gladys.onSceneAction(SCENE_ACTIONS.STOP, async (fields = {}) => {
    if (!api.hasServer()) throw new Error('ComfyUI is not configured');
    if (fields.clear_queue === true) await api.clearQueue();
    await api.interrupt();
    await readQueue();
    return undefined;
  });

  gladys.onSceneAction(SCENE_ACTIONS.FREE_MEMORY, async () => {
    if (!api.hasServer()) throw new Error('ComfyUI is not configured');
    await api.freeMemory();
    statsAt = 0;
    return undefined;
  });

  // --- Configuration button ----------------------------------------------------------

  gladys.onAction(ACTIONS.TEST, async () => {
    if (!api.hasServer()) return all('statusUnconfigured');
    closeSocket();
    reconnectDelay = RECONNECT_MIN_MS;
    const ok = await connect();
    if (!ok)
      return statusMessage()?.message ?? all('statusOffline', { host: hostOf(), error: 'network' });
    let checkpoints = [];
    try {
      checkpoints = await api.checkpoints();
    } catch (err) {
      logger.warn(`Unable to list the checkpoints: ${err.message}`);
    }
    const chosen = config.checkpoint || checkpoints[0] || '';
    return all((lang) => {
      const parts = [statusMessage().message[lang]];
      parts.push(
        checkpoints.length
          ? t('testCheckpoints', lang, {
              n: checkpoints.length,
              list: checkpoints.slice(0, 8).join(', '),
            })
          : t('testNoCheckpoint', lang),
      );
      if (config.checkpoint && !checkpoints.includes(config.checkpoint)) {
        parts.push(t('testCheckpointMissing', lang, { name: config.checkpoint }));
      } else if (chosen) {
        parts.push(t('testBuiltIn', lang, { name: chosen }));
      }
      for (const item of config.workflows) {
        if (!item.source.trim()) continue;
        const parsed = parseWorkflow(item.source);
        if (!parsed.ok) {
          parts.push(`${item.name}: ${t(`workflowError_${parsed.error}`, lang)}`);
          continue;
        }
        const prepared = prepareWorkflow(parsed.workflow, { prompt: 'x', negative: 'y', seed: 1 });
        parts.push(
          prepared.prompts === 0
            ? `${item.name}: ${t('workflowError_no_prompt', lang)}`
            : t('testWorkflowOk', lang, {
                name: item.name,
                nodes: Object.keys(parsed.workflow).length,
                seeds: prepared.seeds,
              }),
        );
      }
      return parts.join(' · ').slice(0, 2000);
    });
  });

  // --- Widgets ------------------------------------------------------------------------

  /**
   * @description Remember the language of the last widget request (the
   * feature names follow it when the configuration says "automatic").
   * @param {string} lang - The language of the request.
   */
  function rememberLanguage(lang) {
    if (!isLanguage(lang) || lang === language) return;
    const before = textLanguage();
    language = lang;
    gladys
      .setConfig({ [INTERNAL_KEYS.language]: lang })
      .catch((err) => logger.warn(`Unable to store the language: ${err.message}`));
    if (textLanguage() !== before) {
      publishDiscovery();
      publishStates();
    }
  }

  const widgetLanguage = (lang) => (isLanguage(lang) ? lang : textLanguage());

  gladys.onWidgetGet(WIDGETS.IMAGE, async ({ language: lang } = {}) => {
    rememberLanguage(lang);
    const language_ = widgetLanguage(lang);
    return buildImageWidget({
      run: lastImageRun(),
      current,
      queue,
      connection,
      workflows: offeredWorkflows(),
      last: state.last(),
      language: language_,
      now: now(),
    });
  });

  gladys.onWidgetGet(WIDGETS.HISTORY, async ({ language: lang } = {}) => {
    rememberLanguage(lang);
    return buildHistoryWidget({
      runs: state
        .runs()
        .map((run) => ({ ...run, hasImage: run.hasImage && Boolean(state.image(run.id)) })),
      connection,
      language: widgetLanguage(lang),
    });
  });

  gladys.onWidgetGet(WIDGETS.SERVER, async ({ language: lang } = {}) => {
    rememberLanguage(lang);
    return buildServerWidget({
      connection,
      stats,
      queue,
      current,
      lastDuration,
      lastSeenAt,
      language: widgetLanguage(lang),
      now: now(),
    });
  });

  gladys.onWidgetGetImage(async (key) => {
    const run = state.runs().find((item) => imageKey(item.id) === key);
    const jpeg = run ? state.image(run.id) : null;
    if (!jpeg) throw new Error(`Unknown image ${String(key).slice(0, 70)}`);
    return jpeg.toString('base64');
  });

  /**
   * @description The buttons of the widgets.
   * @param {string} actionKey - The button.
   * @param {object} [params] - What the content declared.
   * @param {object} [context] - `{ values }` of a form.
   * @returns {Promise<object>} The toast.
   */
  async function widgetAction(actionKey, params = {}, context = {}) {
    try {
      switch (actionKey) {
        case WIDGET_ACTIONS.GENERATE: {
          const values = context?.values;
          if (!values) return all('toastNoForm');
          await generate(
            { prompt: values.prompt, workflow: values.workflow ?? BUILT_IN, seed: values.seed },
            SOURCES.WIDGET,
          );
          return all('toastQueued');
        }
        case WIDGET_ACTIONS.VARIATION: {
          const run = state.run(String(params?.run ?? ''));
          if (!run?.prompt) return all('toastUnknownRun');
          await generate(
            { prompt: run.prompt, workflow: run.workflow || BUILT_IN },
            SOURCES.WIDGET,
          );
          return all('toastQueued');
        }
        case WIDGET_ACTIONS.STOP:
          await api.interrupt();
          await readQueue();
          return all('toastStopped');
        case WIDGET_ACTIONS.CLEAR_QUEUE:
          await api.clearQueue();
          await readQueue();
          return all('toastCleared');
        case WIDGET_ACTIONS.FREE_MEMORY:
          await api.freeMemory();
          statsAt = 0;
          return all('toastFreed');
        default:
          throw new Error(`Unknown button ${actionKey}`);
      }
    } catch (err) {
      if (String(err.message).startsWith('Unknown button')) throw err;
      logger.warn(`Widget action ${actionKey} failed: ${err.message}`);
      return all((lang) => t('toastFailed', lang, { error: err.message.slice(0, 120) }));
    }
  }
  Object.values(WIDGETS).forEach((key) => gladys.onWidgetAction(key, widgetAction));

  // --- Devices and configuration --------------------------------------------------

  gladys.onGetImage(async (device) => {
    if (device?.external_id && device.external_id !== deviceId()) {
      throw new Error('Unknown camera');
    }
    const run = lastImageRun();
    if (!run) throw new Error('No image generated yet');
    return `image/jpg;base64,${state.image(run.id).toString('base64')}`;
  });

  gladys.onScanRequest(async () => {
    if (connection !== 'ok') await connect();
    await publishDiscovery({ force: true });
  });

  gladys.onDeviceCreated(async (device) => {
    if (device.external_id !== deviceId()) return;
    await publishStates();
    const run = lastImageRun();
    if (run) await publishCamera(state.image(run.id));
    refreshWidgets();
  });

  gladys.onDeviceUpdated(async (device) => {
    if (device.external_id === deviceId()) await publishStates();
  });

  /**
   * @description Take a configuration in.
   * @param {object} raw - The raw values.
   * @returns {boolean} The server or the token changed.
   */
  function applyConfig(raw) {
    const previous = config;
    config = normalizeConfig(raw);
    language = readLanguage(raw, language);
    api.setServer(config.serverUrl, config.accessToken);
    return previous.serverUrl !== config.serverUrl || previous.accessToken !== config.accessToken;
  }

  gladys.onConfigUpdated(async (raw) => {
    const before = textLanguage();
    const serverChanged = applyConfig(raw);
    if (serverChanged) {
      closeSocket();
      connection = 'unknown';
      connectionDetail = null;
      lastStatus = null;
      lastDiscovery = null;
      stats = null;
      scaleInputs = undefined;
      reconnectDelay = RECONNECT_MIN_MS;
      nextConnectAt = 0;
      await connect();
    } else {
      if (textLanguage() !== before) {
        await publishDiscovery();
        await publishStates();
      }
      refreshWidgets();
    }
  });

  gladys.on('connected', async () => {
    applyConfig(gladys.config ?? {});
    lastStatus = null;
    lastDiscovery = null;
    nextConnectAt = 0;
    running = connect().then(() => undefined);
    await running;
    if (tickMs > 0 && timer === null) {
      timer = setInterval(() => {
        running = tick().catch((err) => logger.error('Tick failed', err));
      }, tickMs);
      timer.unref?.();
    }
  });

  const stop = () => {
    if (timer !== null) {
      clearInterval(timer);
      timer = null;
    }
    closeSocket();
    for (const id of [...waiters.keys()]) settle(id, null);
  };

  gladys.handleShutdown(async (signal) => {
    logger.info(`Received ${signal} -> graceful shutdown`);
    stop();
    await running;
    state.save();
  });

  return {
    tick,
    stop,
    state,
    connect,
    syncHistory,
    generate,
    waitFor,
    clientId,
    pending: () => pending,
    connection: () => connection,
    queue: () => queue,
    current: () => current,
    socket: () => socket,
    /** @returns {Promise<void>} The work started by the socket or the clock. */
    idle: async () => {
      let last;
      do {
        last = running;
        await last;
        await syncing;
      } while (last !== running);
    },
    FEATURE_KEYS,
  };
}

export { ACTIONS, TICK_MS, MAX_JPEG_BYTES, RECONNECT_MIN_MS, TRIGGERS, GB, parseStats, createApp };
