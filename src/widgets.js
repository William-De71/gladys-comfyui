// -----------------------------------------------------------------------------
// Dashboard widgets, built from what the integration already knows (no
// request to ComfyUI while building them):
//
//   - image:   the last image (16:9 frame), its text, the state of the
//              generation in progress, and two buttons: "Generate" (a form:
//              text, workflow, seed) and "Variation" (same text, new seed);
//   - history: the last 12 images as a poster grid, the details on tap (text,
//              workflow, seed, duration, error, link to the full image);
//   - server:  the queue, the free memory of the GPU and of the computer,
//              the last duration, the version, and the buttons "Stop",
//              "Clear the queue", "Free the memory".
//
// The content stays within the budget of the core (8 components, 1 focal,
// 2 texts, 1 status, 4 buttons) and every text exists in the four languages
// (test/widgets.test.js runs validateWidgetContent on them).
// -----------------------------------------------------------------------------

import { WIDGET_COLORS } from '@gladysassistant/integration-sdk';
import { t, all, ago, formatNumber } from './i18n.js';

const WIDGETS = { IMAGE: 'image', HISTORY: 'history', SERVER: 'server' };
const WIDGET_ACTIONS = {
  GENERATE: 'generate',
  VARIATION: 'variation',
  STOP: 'stop',
  CLEAR_QUEUE: 'clear_queue',
  FREE_MEMORY: 'free_memory',
};
const TTL_SECONDS = 30;
const HISTORY_TTL_SECONDS = 300;
const MAX_GRID = 12;

const GB = 1024 ** 3;

/**
 * @description The key of the image of a run in the widgets (the core caches
 * an image one hour by key: a run never changes its image).
 * @param {string} id - The run.
 * @returns {string} The key.
 */
const imageKey = (id) =>
  `run-${String(id)
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '')
    .slice(0, 59)}`;

/**
 * @description The run of an image key.
 * @param {string} key - The key.
 * @returns {string|null} The run id (lower case), or null.
 */
const runIdOfKey = (key) =>
  typeof key === 'string' && key.startsWith('run-') ? key.slice(4) : null;

/**
 * @description An ISO date, or undefined.
 * @param {number|null} ms - The instant.
 * @returns {string|undefined} The date.
 */
const isoOf = (ms) => (Number.isFinite(ms) && ms > 0 ? new Date(ms).toISOString() : undefined);

/**
 * @description A duration as read: "12.4 s", "2 min 05 s".
 * @param {number|null} seconds - The duration.
 * @param {string} language - The language.
 * @returns {string} The text ("—" when unknown).
 */
function formatDuration(seconds, language) {
  if (!Number.isFinite(seconds)) return '—';
  if (seconds < 60) return `${formatNumber(Math.round(seconds * 10) / 10, language)} s`;
  const minutes = Math.floor(seconds / 60);
  return `${minutes} min ${String(Math.round(seconds % 60)).padStart(2, '0')} s`;
}

/**
 * @description The state of the generation in words and color.
 * @param {object} options - Options.
 * @param {string} options.connection - ok, offline, unconfigured, refused, unknown.
 * @param {object|null} options.current - The run in progress (`{ progress }`).
 * @param {number} options.queue - Runs running and waiting.
 * @param {string} options.language - The language.
 * @returns {{value: string, color: string}} The status row.
 */
function generationState({ connection, current, queue, language }) {
  if (connection === 'unconfigured') {
    return { value: t('stateUnconfigured', language), color: WIDGET_COLORS.WARNING };
  }
  if (connection === 'refused') {
    return { value: t('stateRefused', language), color: WIDGET_COLORS.DANGER };
  }
  if (connection === 'offline') {
    return { value: t('stateOffline', language), color: WIDGET_COLORS.DANGER };
  }
  if (current) {
    const percent = Number.isFinite(current.progress) ? Math.round(current.progress * 100) : null;
    return {
      value:
        percent === null
          ? t('stateGenerating', language)
          : t('stateGeneratingPercent', language, { n: percent }),
      color: WIDGET_COLORS.INFO,
    };
  }
  if (queue > 0) {
    return { value: t('stateQueued', language, { n: queue }), color: WIDGET_COLORS.INFO };
  }
  return { value: t('stateIdle', language), color: WIDGET_COLORS.SUCCESS };
}

/**
 * @description The "Generate" button and its form.
 * @param {object} options - Options.
 * @param {Array<{value: string, label: object}>} options.workflows - The workflows offered
 *   (multi-language labels).
 * @param {string} options.prompt - Text of the last run (the default).
 * @param {string} options.workflow - Workflow of the last run (the default).
 * @param {string} options.language - The language.
 * @returns {object} The button.
 */
function generateButton({ workflows, prompt, workflow, language }) {
  // The form is rendered by the core: its texts are multi-language objects.
  const fields = [
    {
      key: 'prompt',
      type: 'string',
      required: true,
      label: all('fieldPrompt'),
      placeholder: all('fieldPromptPlaceholder'),
      ...(prompt ? { default: prompt.slice(0, 1000) } : {}),
    },
  ];
  if (workflows.length > 1) {
    fields.push({
      key: 'workflow',
      type: 'select',
      required: true,
      label: all('fieldWorkflow'),
      default: workflows.some((item) => item.value === workflow) ? workflow : workflows[0].value,
      options: workflows.map((item) => ({ value: item.value, label: item.label })),
    });
  }
  fields.push({
    key: 'seed',
    type: 'number',
    min: 0,
    label: all('fieldSeed'),
    description: all('fieldSeedHelp'),
  });
  return {
    type: 'button',
    label: t('buttonGenerate', language),
    icon: 'image',
    style: 'primary',
    action: { key: WIDGET_ACTIONS.GENERATE, fields },
  };
}

/**
 * @description The image widget.
 * @param {object} options - Options.
 * @param {object|null} options.run - The last run with an image.
 * @param {object|null} options.current - The run in progress.
 * @param {number} options.queue - Runs running and waiting.
 * @param {string} options.connection - The connection state.
 * @param {Array<{value: string, label: object}>} options.workflows - The workflows offered.
 * @param {object} options.last - `{ prompt, workflow }` of the last run from Gladys.
 * @param {string} options.language - The language.
 * @param {number} options.now - Now (ms).
 * @returns {object} The content.
 */
function buildImageWidget({
  run,
  current,
  queue,
  connection,
  workflows,
  last = {},
  language,
  now,
}) {
  const components = [];
  if (run) {
    components.push({
      type: 'image',
      key: imageKey(run.id),
      fit: 'contain',
      // 100 characters at most in every language.
      alt: all((lang) => t('imageAlt', lang, { prompt: run.prompt || '—' }).slice(0, 100)),
    });
    components.push({
      type: 'text',
      variant: 'body',
      text: run.prompt ? run.prompt.slice(0, 300) : t('noPromptText', language),
    });
  } else {
    components.push({ type: 'text', variant: 'body', text: t('noImageYet', language) });
  }
  const rows = [
    {
      label: t('rowState', language),
      ...generationState({ connection, current, queue, language }),
    },
  ];
  if (run) {
    rows.push({
      label: t('rowMade', language),
      value:
        `${ago(run.endedAt ?? run.createdAt, now, language)} · ${formatDuration(run.duration, language)}`.slice(
          0,
          40,
        ),
      color: WIDGET_COLORS.NEUTRAL,
    });
    rows.push({
      label: t('rowWorkflow', language),
      value: (run.workflowName || t('workflowOther', language)).slice(0, 40),
      color: WIDGET_COLORS.NEUTRAL,
    });
  }
  components.push({ type: 'status', items: rows });
  if (connection === 'ok' && workflows.length > 0) {
    components.push(
      generateButton({
        workflows,
        prompt: last.prompt ?? run?.prompt ?? '',
        workflow: last.workflow ?? run?.workflow ?? '',
        language,
      }),
    );
    const replay = run && run.prompt && workflows.some((item) => item.value === run.workflow);
    if (replay) {
      components.push({
        type: 'button',
        label: t('buttonVariation', language),
        icon: 'shuffle',
        style: 'secondary',
        action: { key: WIDGET_ACTIONS.VARIATION, params: { run: String(run.id).slice(0, 64) } },
      });
    }
  }
  return { ttl_seconds: TTL_SECONDS, components };
}

/**
 * @description The badge of a run in the history.
 * @param {object} run - The run.
 * @param {string} language - The language.
 * @returns {{text: string, color: string}} The badge.
 */
function badgeOf(run, language) {
  if (run.status === 'success') {
    return {
      text: formatDuration(run.duration, language).slice(0, 16),
      color: WIDGET_COLORS.SUCCESS,
    };
  }
  if (run.status === 'interrupted') {
    return { text: t('badgeInterrupted', language), color: WIDGET_COLORS.WARNING };
  }
  if (run.status === 'error')
    return { text: t('badgeFailed', language), color: WIDGET_COLORS.DANGER };
  return { text: t('badgeRunning', language), color: WIDGET_COLORS.INFO };
}

/**
 * @description The details of a run (the detail panel of the history).
 * @param {object} run - The run.
 * @param {string} language - The language.
 * @returns {string} The text.
 */
function detailsOf(run, language) {
  // French puts a space before the colon.
  const line = (key, value) => `${t(key, language)}${language === 'fr' ? ' : ' : ': '}${value}`;
  const lines = [run.prompt || t('noPromptText', language), ''];
  lines.push(line('rowWorkflow', run.workflowName || t('workflowOther', language)));
  lines.push(line('rowSource', t(`source_${run.source}`, language)));
  if (Number.isFinite(run.seed)) lines.push(line('rowSeed', run.seed));
  if (Number.isFinite(run.duration))
    lines.push(line('rowDuration', formatDuration(run.duration, language)));
  if (run.error) lines.push(line('rowError', run.error));
  if (run.output?.filename) lines.push(line('rowFile', run.output.filename));
  return lines.join('\n').slice(0, 2000);
}

/**
 * @description The history widget.
 * @param {object} options - Options.
 * @param {object[]} options.runs - The last runs, newest first.
 * @param {string} options.connection - The connection state.
 * @param {string} options.language - The language.
 * @returns {object} The content.
 */
function buildHistoryWidget({ runs, connection, language }) {
  const items = runs.slice(0, MAX_GRID).map((run) => ({
    title: (run.prompt || t('noPromptText', language)).slice(0, 60),
    ...(isoOf(run.endedAt ?? run.createdAt) ? { date: isoOf(run.endedAt ?? run.createdAt) } : {}),
    ...(run.hasImage ? { image: imageKey(run.id) } : {}),
    badge: badgeOf(run, language),
    description: detailsOf(run, language),
  }));
  if (items.length === 0) {
    const key =
      connection === 'ok' || connection === 'unknown' ? 'noHistory' : `hint_${connection}`;
    return {
      ttl_seconds: TTL_SECONDS,
      components: [{ type: 'text', variant: 'body', text: t(key, language) }],
    };
  }
  return {
    ttl_seconds: HISTORY_TTL_SECONDS,
    components: [{ type: 'card-list', display: 'grid', items }],
  };
}

/**
 * @description Gigabytes as read: "7.6 GB".
 * @param {number|null} bytes - The size.
 * @param {string} language - The language.
 * @returns {string|null} The text.
 */
const gigabytes = (bytes, language) =>
  Number.isFinite(bytes) ? `${formatNumber(Math.round((bytes / GB) * 10) / 10, language)}` : null;

/**
 * @description The server widget.
 * @param {object} options - Options.
 * @param {string} options.connection - The connection state.
 * @param {object|null} options.stats - The last /system_stats ({ version,
 *   ramFree, ramTotal, device: { name, vramFree, vramTotal } }).
 * @param {number} options.queue - Runs running and waiting.
 * @param {object|null} options.current - The run in progress.
 * @param {number|null} options.lastDuration - Seconds.
 * @param {number} options.lastSeenAt - Last answer of the server (ms).
 * @param {string} options.language - The language.
 * @param {number} options.now - Now (ms).
 * @returns {object} The content.
 */
function buildServerWidget({
  connection,
  stats,
  queue,
  current,
  lastDuration,
  lastSeenAt,
  language,
  now,
}) {
  const components = [
    {
      type: 'value',
      value: Number.isFinite(queue) ? queue : '—',
      label: t('tileQueue', language),
      icon: 'layers',
      color: queue > 0 ? WIDGET_COLORS.INFO : WIDGET_COLORS.NEUTRAL,
    },
  ];
  const vram = stats?.device?.vramTotal > 0 ? gigabytes(stats.device.vramFree, language) : null;
  if (vram !== null) {
    components.push({
      type: 'value',
      value: vram,
      unit: 'GB',
      label: t('tileVram', language),
      icon: 'cpu',
      color:
        stats.device.vramFree / stats.device.vramTotal < 0.1
          ? WIDGET_COLORS.WARNING
          : WIDGET_COLORS.NEUTRAL,
    });
  }
  const ram = gigabytes(stats?.ramFree, language);
  if (ram !== null) {
    components.push({
      type: 'value',
      value: ram,
      unit: 'GB',
      label: t('tileRam', language),
      icon: 'server',
    });
  }
  components.push({
    type: 'value',
    value: Number.isFinite(lastDuration) ? Math.round(lastDuration * 10) / 10 : '—',
    unit: 's',
    label: t('tileLastDuration', language),
    icon: 'clock',
  });
  const rows = [
    {
      label: t('rowState', language),
      ...generationState({ connection, current, queue, language }),
    },
    {
      label: t('rowLastSeen', language),
      value: ago(lastSeenAt, now, language),
      color: WIDGET_COLORS.NEUTRAL,
    },
  ];
  if (stats?.version)
    rows.push({
      label: 'ComfyUI',
      value: stats.version.slice(0, 40),
      color: WIDGET_COLORS.NEUTRAL,
    });
  if (stats?.device?.name) {
    rows.push({
      label: t('rowDevice', language),
      value: stats.device.name.slice(0, 40),
      color: WIDGET_COLORS.NEUTRAL,
    });
  }
  components.push({ type: 'status', items: rows });
  if (['offline', 'unconfigured', 'refused'].includes(connection)) {
    components.push({ type: 'text', variant: 'body', text: t(`hint_${connection}`, language) });
    return { ttl_seconds: TTL_SECONDS, components };
  }
  if (current || queue > 0) {
    components.push({
      type: 'button',
      label: t('buttonStop', language),
      icon: 'square',
      style: 'danger',
      action: { key: WIDGET_ACTIONS.STOP, confirm: true },
    });
  }
  if (queue > 1) {
    components.push({
      type: 'button',
      label: t('buttonClearQueue', language),
      icon: 'x-circle',
      style: 'secondary',
      action: { key: WIDGET_ACTIONS.CLEAR_QUEUE, confirm: true },
    });
  }
  components.push({
    type: 'button',
    label: t('buttonFreeMemory', language),
    icon: 'trash-2',
    style: 'secondary',
    action: { key: WIDGET_ACTIONS.FREE_MEMORY },
  });
  return { ttl_seconds: TTL_SECONDS, components };
}

export {
  WIDGETS,
  WIDGET_ACTIONS,
  MAX_GRID,
  imageKey,
  runIdOfKey,
  formatDuration,
  generationState,
  buildImageWidget,
  buildHistoryWidget,
  buildServerWidget,
};
