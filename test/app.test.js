// The whole integration against the fake Gladys of the SDK, a fake ComfyUI
// client and a fake WebSocket: connection, baseline, generation from scenes
// and widgets, finished runs, images, triggers, errors, persistence.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, statSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';

import { createApp, MAX_JPEG_BYTES, RECONNECT_MIN_MS } from '../src/app.js';
import { AuthError } from '../src/comfyui-api.js';
import { PREVIEW_NODES } from '../src/workflow.js';
import {
  T0,
  FLUX_WORKFLOW,
  fakeApi,
  historyEntry,
  unreachable,
  badPrompt,
} from './helpers/fixtures.js';

const CONFIG = { server_url: '192.168.1.20:8188', language: 'en' };
const DEVICE = 'ext:test-integration:server:comfyui';
const IMAGE = `${DEVICE}:image`;

async function start({
  config = CONFIG,
  api = fakeApi(),
  statePath = null,
  created = true,
  open = true,
  actionWaitMs = 2000,
} = {}) {
  const clock = { now: T0 };
  let ids = 0;
  const gladys = createFakeGladys({ config: { ...config } });
  const app = createApp(gladys, {
    api,
    now: () => clock.now,
    statePath,
    tickMs: 0,
    timezone: 'Europe/Paris',
    newId: () => `00000000-0000-4000-8000-${String(++ids).padStart(12, '0')}`,
    random: () => 0.25,
    actionWaitMs,
  });
  await gladys.connect();
  if (created) {
    for (const device of gladys.fake.discoveredDevices) await gladys.fake.deviceCreated(device);
  }
  if (open && api.socket()) {
    api.socket().open();
    await app.idle();
  }
  /** A run finishes on the server: in /history, then the status message. */
  const finish = async (id, entry = historyEntry()) => {
    api.entries[id] = entry;
    api
      .socket()
      .message({ type: 'status', data: { status: { exec_info: { queue_remaining: 0 } } } });
    await app.idle();
  };
  const advance = async (ms) => {
    clock.now += ms;
    await app.tick();
    await app.idle();
  };
  const state = (key) => gladys.fake.lastState(`${DEVICE}:${key}`);
  return { gladys, app, api, clock, finish, advance, state };
}

const nextTick = () => new Promise((resolve) => setImmediate(resolve));

test('without an address: nothing is requested, the configuration says what to do', async () => {
  const { gladys, api } = await start({ config: {} });
  assert.deepEqual(api.calls, []);
  assert.equal(gladys.fake.connectionStatus.connected, false);
  assert.match(gladys.fake.connectionStatus.message.fr, /adresse de votre serveur ComfyUI/);
  assert.deepEqual(gladys.fake.discoveredDevices, []);
});

test('connection: stats, queue, baseline of the history, socket; one device of 4 features', async () => {
  const api = fakeApi();
  api.entries = { 'old-1': historyEntry(), 'old-2': historyEntry({ status: 'error' }) };
  const { gladys, state, app } = await start({ api });
  assert.deepEqual(api.calls.slice(0, 4), ['systemStats', 'queue', 'history:20', 'openSocket']);
  assert.equal(gladys.fake.connectionStatus.connected, true);
  assert.equal(
    gladys.fake.connectionStatus.message.en,
    'Connected to ComfyUI 0.47.0 at 192.168.1.20:8188 (NVIDIA GeForce RTX 4070).',
  );
  const [device] = gladys.fake.discoveredDevices;
  assert.equal(device.external_id, DEVICE);
  assert.equal(device.model, 'ComfyUI 0.47.0');
  assert.deepEqual(
    device.features.map((f) => [f.name, f.category, f.type]),
    [
      ['Last image', 'camera', 'image'],
      ['Status', 'text', 'text'],
      ['Queue', 'counter-sensor', 'integer'],
      ['Last generation time', 'duration', 'decimal'],
    ],
  );
  assert.equal(state('status'), 'Idle');
  assert.equal(state('queue'), 0);
  assert.deepEqual(gladys.fake.sceneEvents, [], 'the runs before the first start never fire');
  assert.deepEqual(gladys.fake.cameraImages, []);
  assert.equal(app.socket().clientId, app.clientId);
});

test('a scene generates an image: queued with our id, the action waits, the camera shows it, no trigger', async () => {
  const { gladys, api, finish, state, app } = await start();
  const ack = gladys.fake.sceneAction('generate_image', {
    prompt: '  a red fox in the snow ',
    wait: true,
  });
  await nextTick();
  await nextTick();
  const [queued] = api.prompts;
  assert.equal(queued.clientId, app.clientId);
  assert.equal(queued.promptId, '00000000-0000-4000-8000-000000000002');
  const graph = queued.workflow;
  assert.equal(graph[6].inputs.text, 'a red fox in the snow');
  assert.equal(
    graph[7].inputs.text,
    'blurry, low quality, watermark, text',
    'the default negative',
  );
  assert.equal(
    graph[4].inputs.ckpt_name,
    'sd_xl_base_1.0.safetensors',
    'no checkpoint set: the first one',
  );
  assert.equal(graph[3].inputs.seed, 2 ** 46);
  assert.ok(graph[PREVIEW_NODES.save] && graph[PREVIEW_NODES.scale]);
  assert.equal(state('status'), 'Generating');

  api.socket().message({ type: 'execution_start', data: { prompt_id: queued.promptId } });
  api
    .socket()
    .message({ type: 'progress', data: { prompt_id: queued.promptId, value: 10, max: 25 } });
  await app.idle();
  assert.deepEqual(app.current(), { id: queued.promptId, progress: 0.4 });

  await finish(queued.promptId, historyEntry({ text: 'a red fox in the snow', seconds: 12.34 }));
  const { data } = await ack;
  assert.deepEqual(data.outputs, {
    run_id: queued.promptId,
    status: 'done',
    seed: 2 ** 46,
    duration_seconds: 12.3,
    image_url: 'http://192.168.1.20:8188/view?filename=Gladys_00001_.png&subfolder=&type=output',
  });
  assert.equal(gladys.fake.cameraImages.length, 1);
  assert.equal(gladys.fake.cameraImages[0].device_external_id, IMAGE);
  assert.match(gladys.fake.cameraImages[0].image, /^image\/jpg;base64,\/9j\//);
  assert.ok(api.calls.includes('jpeg:ComfyUI_temp_abcde_00001_.png,85'), 'the preview at 85');
  assert.deepEqual(gladys.fake.sceneEvents, [], 'a run a scene asked for never fires (no loop)');
  assert.equal(state('last_duration'), 12.3);
  assert.equal(state('status'), 'Idle');
  assert.equal(app.current(), null);
});

test('the dashboard form generates; the run fires "image ready" with its details', async () => {
  const { gladys, api, finish } = await start({
    config: { ...CONFIG, workflow_1_name: 'Flux', workflow_1: JSON.stringify(FLUX_WORKFLOW) },
  });
  const ack = await gladys.fake.widgetAction(
    'image',
    'generate',
    {},
    { values: { prompt: 'a lighthouse', workflow: 'workflow_1', seed: 7 } },
  );
  assert.match(ack.data.message.en, /Image requested/);
  const [queued] = api.prompts;
  assert.equal(queued.workflow[6].inputs.text, 'a lighthouse');
  assert.equal(queued.workflow[25].inputs.noise_seed, 7);
  await finish(queued.promptId);
  assert.deepEqual(gladys.fake.sceneEvents, [
    {
      key: 'image_ready',
      data: {
        run_id: queued.promptId,
        source: 'widget',
        workflow: 'workflow_1',
        workflow_name: 'Flux',
        prompt: 'a lighthouse',
        seed: 7,
        duration_seconds: 8.4,
        image_url:
          'http://192.168.1.20:8188/view?filename=Gladys_00001_.png&subfolder=&type=output',
      },
    },
  ]);
  // "Variation": same text and workflow, a new seed.
  await gladys.fake.widgetAction('image', 'variation', { run: queued.promptId });
  const variation = api.prompts[1];
  assert.equal(variation.workflow[6].inputs.text, 'a lighthouse');
  assert.equal(variation.workflow[25].inputs.noise_seed, 2 ** 46);
});

test('images made in ComfyUI itself: followed by default, ignored when the option is off', async () => {
  const first = await start();
  await first.finish('foreign-1', historyEntry({ text: 'made by hand', preview: false }));
  assert.equal(first.gladys.fake.sceneEvents.length, 1);
  assert.deepEqual(
    [first.gladys.fake.sceneEvents[0].data.source, first.gladys.fake.sceneEvents[0].data.prompt],
    ['comfyui', 'made by hand'],
  );
  assert.ok(first.api.calls.includes('jpeg:Gladys_00001_.png,85'), 'no preview: the output');
  assert.equal(first.gladys.fake.cameraImages.length, 1);

  const second = await start({ config: { ...CONFIG, follow_all: false } });
  await second.finish('foreign-2');
  assert.deepEqual(second.gladys.fake.sceneEvents, []);
  assert.deepEqual(second.gladys.fake.cameraImages, []);
  // handled once: a second status message changes nothing
  await second.finish('foreign-2');
  assert.equal(second.api.calls.filter((c) => c.startsWith('jpeg')).length, 0);
});

test('failures: a run in error fires "generation failed"; the scene action fails with the reason', async () => {
  const { gladys, api, finish } = await start();
  await gladys.fake.widgetAction('image', 'generate', {}, { values: { prompt: 'too big' } });
  await finish(api.prompts[0].promptId, historyEntry({ status: 'error' }));
  assert.deepEqual(gladys.fake.sceneEvents.at(-1), {
    key: 'generation_failed',
    data: {
      run_id: api.prompts[0].promptId,
      source: 'widget',
      workflow: 'built_in',
      workflow_name: 'Built-in (text to image)',
      prompt: 'too big',
      error: 'CUDA out of memory',
      node_type: 'KSampler',
    },
  });
  const ack = gladys.fake.sceneAction('generate_image', { prompt: 'again' });
  await nextTick();
  await nextTick();
  await finish(api.prompts[1].promptId, historyEntry({ status: 'interrupted' }));
  const result = await ack;
  assert.match(result.error ?? JSON.stringify(result), /ComfyUI: interrupted/);
  assert.equal(gladys.fake.sceneEvents.length, 1, 'still no event for a scene run');
});

test('the action without waiting, or past its wait: "queued", the image comes later', async () => {
  const { gladys, api, finish } = await start({ actionWaitMs: 20 });
  const now = await gladys.fake.sceneAction('generate_image', { prompt: 'a', wait: false });
  assert.deepEqual(now.data.outputs, {
    run_id: api.prompts[0].promptId,
    status: 'queued',
    seed: 2 ** 46,
  });
  const late = await gladys.fake.sceneAction('generate_image', { prompt: 'b' });
  assert.equal(late.data.outputs.status, 'queued');
  await finish(api.prompts[1].promptId);
  assert.equal(gladys.fake.cameraImages.length, 1, 'the camera still gets it');
});

test('refusals before queueing: empty text, unknown or invalid workflow, bad prompt, no checkpoint', async () => {
  const api = fakeApi();
  const ui = JSON.stringify({ last_node_id: 3, nodes: [], links: [] });
  const empty = JSON.stringify({ 1: { class_type: 'EmptyImage', inputs: { width: 8 } } });
  const { gladys } = await start({
    api,
    config: { ...CONFIG, workflow_1: ui, workflow_2: empty, workflow_2_name: 'Blank' },
  });
  const error = async (fields) => {
    const ack = await gladys.fake.sceneAction('generate_image', fields);
    return ack.error ?? JSON.stringify(ack);
  };
  assert.match(await error({ prompt: '   ' }), /text of the image is empty/);
  assert.match(await error({ prompt: 'x', workflow: 'workflow_3' }), /Workflow 3: empty/);
  assert.match(await error({ prompt: 'x', workflow: 'workflow_1' }), /Export \(API\)/);
  assert.match(
    await error({ prompt: 'x', workflow: 'workflow_2' }),
    /Blank: no place for the text/,
  );
  api.queuePrompt = async () => {
    throw badPrompt();
  };
  assert.match(await error({ prompt: 'x' }), /CheckpointLoaderSimple: Value not in list/);
  api.checkpointList = [];
  assert.match(await error({ prompt: 'x' }), /No checkpoint in models\/checkpoints/);
  assert.equal(api.prompts.length, 0);
  assert.equal(api.calls.filter((c) => c === 'queuePrompt').length, 0);
});

test('a camera image always fits: the quality goes down until 110 000 bytes', async () => {
  const api = fakeApi();
  api.jpegSize = (quality) => (quality >= 55 ? 200000 : 90000);
  const { gladys, finish } = await start({ api });
  await finish('big-1');
  assert.deepEqual(
    api.calls.filter((c) => c.startsWith('jpeg')),
    [
      'jpeg:ComfyUI_temp_abcde_00001_.png,85',
      'jpeg:ComfyUI_temp_abcde_00001_.png,70',
      'jpeg:ComfyUI_temp_abcde_00001_.png,55',
      'jpeg:ComfyUI_temp_abcde_00001_.png,40',
    ],
  );
  const base64 = gladys.fake.cameraImages[0].image.split(',')[1];
  assert.ok(Buffer.from(base64, 'base64').length <= MAX_JPEG_BYTES);
  api.jpegSize = 500000;
  await finish('huge-2');
  assert.equal(gladys.fake.cameraImages.length, 1, 'too large even at 20: no camera image');
  assert.equal(gladys.fake.sceneEvents.at(-1).data.run_id, 'huge-2', 'the trigger still fires');
});

test('offline, refused, reconnection with a backoff', async () => {
  const api = fakeApi();
  api.fail.systemStats = unreachable();
  const { gladys, advance, state } = await start({ api, open: false });
  assert.equal(gladys.fake.connectionStatus.connected, false);
  assert.match(
    gladys.fake.connectionStatus.message.en,
    /does not answer at 192\.168\.1\.20:8188 \(ECONNREFUSED\)/,
  );
  assert.deepEqual(gladys.fake.discoveredDevices, [], 'never reached: nothing to offer yet');
  assert.equal(api.calls.filter((c) => c === 'systemStats').length, 1);
  await advance(RECONNECT_MIN_MS - 1000);
  assert.equal(api.calls.filter((c) => c === 'systemStats').length, 1, 'not before the backoff');
  await advance(RECONNECT_MIN_MS * 2);
  assert.equal(api.calls.filter((c) => c === 'systemStats').length, 2);
  delete api.fail.systemStats;
  await advance(RECONNECT_MIN_MS * 4);
  assert.equal(gladys.fake.connectionStatus.connected, true);
  assert.equal(gladys.fake.discoveredDevices.length, 1);
  for (const device of gladys.fake.discoveredDevices) await gladys.fake.deviceCreated(device);
  // the socket drops: offline only if the server stops answering too
  api.socket().open();
  api.socket().close();
  api.fail.systemStats = new AuthError(401);
  await advance(RECONNECT_MIN_MS + 1000);
  assert.match(gladys.fake.connectionStatus.message.en, /refused the access token/);
  assert.equal(state('status'), 'Access refused');
});

test('without the socket, the clock reads the queue and the history', async () => {
  const { gladys, api, advance, app } = await start({ open: false });
  assert.equal(app.socket() !== null, true, 'opened, never connected');
  api.queueState = { queue_running: [[3, 'run-x', {}, {}, []]], queue_pending: [[4, 'run-y']] };
  await advance(15000);
  assert.equal(app.queue(), 2);
  assert.deepEqual(app.current(), { id: 'run-x', progress: null });
  api.queueState = { queue_running: [], queue_pending: [] };
  api.entries['run-x'] = historyEntry();
  await advance(15000);
  assert.equal(app.queue(), 0);
  assert.equal(gladys.fake.sceneEvents.length, 1);
});

test('restart: nothing fires twice, the last image comes back on the camera and the widgets', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'gladys-comfyui-'));
  const statePath = join(dir, 'state.json');
  const api = fakeApi();
  const first = await start({ api, statePath });
  await first.finish('run-1');
  await first.gladys.fake.shutdown();
  assert.equal(statSync(statePath).mode & 0o777, 0o600);
  assert.deepEqual(readdirSync(join(dir, 'images')), ['run-1.jpg']);

  const api2 = fakeApi();
  api2.entries = { 'run-1': historyEntry() };
  const second = await start({ api: api2, statePath });
  assert.deepEqual(second.gladys.fake.sceneEvents, []);
  assert.equal(
    second.gladys.fake.cameraImages.length,
    1,
    'published again when the device is created',
  );
  const image = await second.gladys.fake.widgetGetImage('run-run-1');
  assert.equal(Buffer.from(image.data.image, 'base64')[0], 0xff);
  const fresh = await second.gladys.fake.getImage(second.gladys.fake.devices[0]);
  assert.match(fresh.data.image, /^image\/jpg;base64,/);
});

test('stop, clear the queue, free the memory: scene actions and widget buttons', async () => {
  const { gladys, api } = await start();
  await gladys.fake.sceneAction('stop_generation', { clear_queue: true });
  await gladys.fake.sceneAction('stop_generation', {});
  await gladys.fake.sceneAction('free_memory', {});
  assert.deepEqual(
    api.calls.filter((c) => ['interrupt', 'clearQueue', 'freeMemory'].includes(c)),
    ['clearQueue', 'interrupt', 'interrupt', 'freeMemory'],
  );
  const toast = await gladys.fake.widgetAction('server', 'free_memory');
  assert.match(toast.data.message.fr, /Modèles déchargés/);
  const stop = await gladys.fake.widgetAction('server', 'stop');
  assert.match(stop.data.message.de, /gestoppt/);
  api.fail.clearQueue = unreachable();
  const failed = await gladys.fake.widgetAction('server', 'clear_queue');
  assert.match(failed.data.message.en, /ComfyUI refused: ComfyUI unreachable/);
  const noForm = await gladys.fake.widgetAction('image', 'generate');
  assert.match(noForm.data.message.en, /button forms/);
});

test('"Test the connection" lists the checkpoints and checks the workflows', async () => {
  const { gladys } = await start({
    config: {
      ...CONFIG,
      checkpoint: 'missing.safetensors',
      workflow_1_name: 'Flux',
      workflow_1: JSON.stringify(FLUX_WORKFLOW),
      workflow_2: '{"broken"',
    },
  });
  const ack = await gladys.fake.action('test_connection');
  const { en, fr } = ack.data.message;
  assert.match(en, /^Connected to ComfyUI 0\.47\.0/);
  assert.match(en, /2 checkpoint\(s\): sd_xl_base_1\.0\.safetensors, v1-5-pruned\.safetensors/);
  assert.match(en, /the checkpoint "missing\.safetensors" is not on the server/);
  assert.match(en, /Flux: OK \(13 nodes, 1 seed\(s\)\)/);
  assert.match(en, /Workflow 2: not valid JSON/);
  assert.match(fr, /Flux : OK \(13 nœuds, 1 graine\(s\)\)/);
});

test('a new address reconnects; the language of the widgets names the features', async () => {
  const { gladys, api } = await start({ config: { server_url: 'h1:8188' } });
  await gladys.fake.widgetGet('server', { language: 'de' });
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(gladys.fake.discoveredDevices[0].features[2].name, 'Warteschlange');
  const before = api.sockets.length;
  await gladys.fake.configUpdated({ server_url: 'h2:8188', last_language: 'de' });
  assert.equal(api.sockets.length, before + 1);
  assert.equal(api.sockets[before - 1].closed, true, 'the old socket is closed');
  assert.match(gladys.fake.connectionStatus.message.en, /at h2:8188/);
});
