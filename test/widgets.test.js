// The widgets: every content passes validateWidgetContent of the SDK (what
// the core would keep), in every language and state.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateWidgetContent, validateWidgetImage } from '@gladysassistant/integration-sdk';
import {
  buildImageWidget,
  buildHistoryWidget,
  buildServerWidget,
  imageKey,
  runIdOfKey,
  formatDuration,
  WIDGET_ACTIONS,
} from '../src/widgets.js';
import { LANGUAGES, all } from '../src/i18n.js';
import { readFileSync } from 'node:fs';

const NOW = Date.parse('2026-12-04T18:00:00Z');
const RUN = {
  id: '6b1f2c3d-0a9e-4c1b-8f7e-123456789abc',
  source: 'widget',
  prompt: 'A cosy wooden house under the snow at sunset, warm windows, watercolour',
  workflow: 'built_in',
  workflowName: 'Built-in (text to image)',
  seed: 123456,
  status: 'success',
  duration: 9.8,
  createdAt: NOW - 120000,
  endedAt: NOW - 100000,
  hasImage: true,
  output: { filename: 'Gladys_00012_.png', subfolder: '', type: 'output' },
};
const WORKFLOWS = [
  { value: 'built_in', label: all('workflowBuiltIn') },
  { value: 'workflow_1', label: all(() => 'Flux portrait') },
];
const STATS = {
  version: '0.47.0',
  ramFree: 21474836480,
  ramTotal: 34359738368,
  device: { name: 'NVIDIA GeForce RTX 4070', vramFree: 800000000, vramTotal: 12878086144 },
};

const valid = (content, label) => assert.deepEqual(validateWidgetContent(content), [], label);
const types = (content) => content.components.map((c) => c.type);

test('image widget: image, text, state, "Generate" with its form, "Variation"', () => {
  for (const language of LANGUAGES) {
    const content = buildImageWidget({
      run: RUN,
      current: { id: 'x', progress: 0.42 },
      queue: 1,
      connection: 'ok',
      workflows: WORKFLOWS,
      last: { prompt: 'a red fox', workflow: 'workflow_1' },
      language,
      now: NOW,
    });
    valid(content, language);
    assert.deepEqual(types(content), ['image', 'text', 'status', 'button', 'button']);
  }
  const content = buildImageWidget({
    run: RUN,
    current: { id: 'x', progress: 0.42 },
    queue: 1,
    connection: 'ok',
    workflows: WORKFLOWS,
    last: { prompt: 'a red fox', workflow: 'workflow_1' },
    language: 'fr',
    now: NOW,
  });
  assert.equal(content.components[0].key, `run-${RUN.id}`);
  assert.equal(content.components[2].items[0].value, 'Génération… 42 %');
  const generate = content.components[3];
  assert.equal(generate.action.key, WIDGET_ACTIONS.GENERATE);
  assert.deepEqual(
    generate.action.fields.map((f) => [f.key, f.default]),
    [
      ['prompt', 'a red fox'],
      ['workflow', 'workflow_1'],
      ['seed', undefined],
    ],
  );
  assert.deepEqual(content.components[4].action, {
    key: WIDGET_ACTIONS.VARIATION,
    params: { run: RUN.id },
  });
});

test('image widget: empty, one workflow (no select), offline (no button)', () => {
  const empty = buildImageWidget({
    run: null,
    current: null,
    queue: 0,
    connection: 'ok',
    workflows: WORKFLOWS.slice(0, 1),
    language: 'en',
    now: NOW,
  });
  valid(empty);
  assert.deepEqual(types(empty), ['text', 'status', 'button']);
  assert.deepEqual(
    empty.components[2].action.fields.map((f) => f.key),
    ['prompt', 'seed'],
  );
  assert.match(empty.components[0].text, /No image yet/);
  for (const connection of ['offline', 'unconfigured', 'refused']) {
    const content = buildImageWidget({
      run: RUN,
      current: null,
      queue: 0,
      connection,
      workflows: WORKFLOWS,
      language: 'de',
      now: NOW,
    });
    valid(content, connection);
    assert.ok(!types(content).includes('button'), connection);
  }
  const otherWorkflow = buildImageWidget({
    run: { ...RUN, workflow: '' },
    current: null,
    queue: 0,
    connection: 'ok',
    workflows: WORKFLOWS,
    language: 'en',
    now: NOW,
  });
  assert.equal(
    types(otherWorkflow).filter((t) => t === 'button').length,
    1,
    'no variation of a run made elsewhere',
  );
});

test('history widget: a poster grid with the details on tap', () => {
  const runs = Array.from({ length: 14 }, (_, i) => ({
    ...RUN,
    id: `run-${i}`,
    status: i === 1 ? 'error' : i === 2 ? 'interrupted' : 'success',
    error: i === 1 ? 'CUDA out of memory' : null,
    hasImage: i > 2,
    source: i % 2 ? 'scene' : 'comfyui',
  }));
  for (const language of LANGUAGES) {
    const content = buildHistoryWidget({ runs, connection: 'ok', language });
    valid(content, language);
    assert.equal(content.components[0].items.length, 12);
  }
  const [first, failed, stopped, withImage] = buildHistoryWidget({
    runs,
    connection: 'ok',
    language: 'fr',
  }).components[0].items;
  assert.equal(first.badge.color, 'success');
  assert.deepEqual(failed.badge, { text: 'Échec', color: 'danger' });
  assert.equal(stopped.badge.text, 'Arrêtée');
  assert.equal(withImage.image, 'run-run-3');
  assert.equal(first.image, undefined);
  assert.match(failed.description, /Erreur : CUDA out of memory/);
  assert.match(
    withImage.description,
    /Graine : 123456\nDurée : 9,8 s\nFichier : Gladys_00012_\.png/,
  );
  const empty = buildHistoryWidget({ runs: [], connection: 'offline', language: 'en' });
  valid(empty);
  assert.match(empty.components[0].text, /does not answer/);
});

test('server widget: tiles, state, buttons by situation', () => {
  for (const language of LANGUAGES) {
    const content = buildServerWidget({
      connection: 'ok',
      stats: STATS,
      queue: 3,
      current: { id: 'x', progress: null },
      lastDuration: 9.84,
      lastSeenAt: NOW - 1000,
      language,
      now: NOW,
    });
    valid(content, language);
    assert.deepEqual(types(content), [
      'value',
      'value',
      'value',
      'value',
      'status',
      'button',
      'button',
      'button',
    ]);
  }
  const busy = buildServerWidget({
    connection: 'ok',
    stats: STATS,
    queue: 3,
    current: { id: 'x', progress: null },
    lastDuration: 9.84,
    lastSeenAt: NOW,
    language: 'en',
    now: NOW,
  });
  assert.deepEqual(busy.components[1], {
    type: 'value',
    value: '0.7',
    unit: 'GB',
    label: 'Free VRAM',
    icon: 'cpu',
    color: 'warning',
  });
  assert.equal(busy.components[3].value, 9.8);
  assert.deepEqual(
    busy.components.filter((c) => c.type === 'button').map((c) => c.action.key),
    ['stop', 'clear_queue', 'free_memory'],
  );
  const idle = buildServerWidget({
    connection: 'ok',
    stats: { ...STATS, device: { name: 'cpu', vramFree: null, vramTotal: null } },
    queue: 0,
    current: null,
    lastDuration: null,
    lastSeenAt: NOW,
    language: 'en',
    now: NOW,
  });
  valid(idle);
  assert.deepEqual(
    types(idle),
    ['value', 'value', 'value', 'status', 'button'],
    'no VRAM tile on a CPU',
  );
  const offline = buildServerWidget({
    connection: 'offline',
    stats: null,
    queue: 0,
    current: null,
    lastDuration: null,
    lastSeenAt: 0,
    language: 'es',
    now: NOW,
  });
  valid(offline);
  assert.deepEqual(types(offline), ['value', 'value', 'status', 'text']);
});

test('image keys, durations, images', () => {
  assert.equal(imageKey('6B1F-xx_y'), 'run-6b1f-xxy');
  assert.match(imageKey('a'.repeat(100)), /^[a-z0-9][a-z0-9-]{0,63}$/);
  assert.equal(runIdOfKey('run-abc'), 'abc');
  assert.equal(runIdOfKey('other'), null);
  assert.equal(formatDuration(9.84, 'fr'), '9,8 s');
  assert.equal(formatDuration(125, 'en'), '2 min 05 s');
  assert.equal(formatDuration(null, 'en'), '—');
  // a JPEG ComfyUI made (/view?preview=jpeg) is an image Gladys keeps
  const jpeg = readFileSync(new URL('./fixtures/sample.jpg', import.meta.url));
  assert.deepEqual(validateWidgetImage(jpeg.toString('base64')), []);
});
