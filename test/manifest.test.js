import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { TRIGGERS, SCENE_ACTIONS } from '../src/events.js';
import { ACTIONS } from '../src/app.js';
import { WIDGETS, WIDGET_ACTIONS } from '../src/widgets.js';
import {
  SIZE,
  STEPS,
  CFG,
  DEFAULT_NEGATIVE,
  WORKFLOW_SLOTS,
  BUILT_IN,
  AUTO_LANGUAGE,
} from '../src/config.js';
import { SAMPLERS, SCHEDULERS } from '../src/workflow.js';
import { SOURCES } from '../src/events.js';
import { LANGUAGES } from '../src/i18n.js';

const read = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const manifest = read('../gladys-assistant-integration.json');
const pkg = read('../package.json');
const byKey = (list) => new Map(list.map((entry) => [entry.key, entry]));
const values = (field) => field.options.map((option) => option.value);
const source = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const REPO = 'William-De71/gladys-comfyui';

test('a device integration, in lockstep with package.json, at 0.x until 1.0.0 is decided', () => {
  assert.equal(manifest.type, 'device');
  assert.equal(manifest.name, 'ComfyUI');
  assert.equal(manifest.version, pkg.version);
  assert.match(pkg.version, /^0\./);
  assert.equal(manifest.docker_image, `ghcr.io/william-de71/gladys-comfyui:${pkg.version}`);
  assert.equal(manifest.cover_image, `https://raw.githubusercontent.com/${REPO}/main/cover.jpg`);
  assert.equal(pkg.license, 'Apache-2.0');
  assert.equal(pkg.name, 'gladys-comfyui');
});

test('declares the local transport: one ComfyUI server of the network, through its client only', () => {
  assert.deepEqual(manifest.transports, ['local']);
  for (const file of [
    'workflow',
    'app',
    'device',
    'events',
    'widgets',
    'state',
    'config',
    'i18n',
  ]) {
    assert.doesNotMatch(
      source(`../src/${file}.js`),
      /fetch\(|new WebSocket|node:https?|node:net|node:dgram/,
      file,
    );
  }
  assert.match(source('../src/comfyui-api.js'), /fetchImpl\(/);
  assert.doesNotMatch(source('../src/app.js'), /publishTransports|GLADYS_PREFER_LOCAL/);
});

test('Gladys 5.3.0; no permission, no webhook; the token a secret, never required', () => {
  assert.equal(manifest.gladys_version, '>=5.3.0');
  assert.deepEqual(manifest.categories, ['assistants', 'multimedia', 'leisure']);
  for (const key of ['location', 'network_wake', 'containers', 'network_discovery', 'webhooks']) {
    assert.equal(manifest[key], undefined, key);
  }
  const config = byKey(manifest.config_schema);
  assert.deepEqual(
    [config.get('server_url').type, config.get('server_url').required],
    ['string', true],
  );
  assert.deepEqual(
    [config.get('access_token').type, config.get('access_token').required],
    ['secret', undefined],
  );
  assert.match(config.get('intro').description.en, /never leave your home/);
});

test('declares exactly the scene triggers, actions and widgets the code handles', () => {
  const app = source('../src/app.js');
  assert.deepEqual(
    manifest.scene_triggers.map((t) => t.key),
    Object.values(TRIGGERS),
  );
  assert.deepEqual(
    manifest.scene_actions.map((a) => a.key),
    Object.values(SCENE_ACTIONS),
  );
  assert.deepEqual(
    manifest.widgets.map((w) => w.key),
    Object.values(WIDGETS),
  );
  for (const key of Object.keys(WIDGETS)) {
    assert.match(app, new RegExp(`onWidgetGet\\(WIDGETS\\.${key}`), key);
  }
  assert.match(
    app,
    /Object\.values\(WIDGETS\)\.forEach\(\(key\) => gladys\.onWidgetAction\(key, widgetAction\)\)/,
  );
  assert.deepEqual(Object.values(WIDGET_ACTIONS), [
    'generate',
    'variation',
    'stop',
    'clear_queue',
    'free_memory',
  ]);
  for (const key of Object.keys(SCENE_ACTIONS)) {
    assert.match(app, new RegExp(`onSceneAction\\(SCENE_ACTIONS\\.${key}`), key);
  }
  assert.deepEqual(
    manifest.actions.map((a) => a.key),
    Object.values(ACTIONS),
  );
  for (const key of Object.keys(ACTIONS)) {
    assert.match(app, new RegExp(`onAction\\(ACTIONS\\.${key}`), key);
  }
  // Every trigger field is a key of the event data, filters by equality.
  for (const trigger of manifest.scene_triggers) {
    for (const field of trigger.fields) {
      assert.ok(['source', 'workflow'].includes(field.key), `${trigger.key}.${field.key}`);
      assert.ok(!field.required, `${trigger.key}: empty = every one`);
    }
    assert.deepEqual(
      trigger.variables.slice(0, 4).map((v) => v.key),
      ['prompt', 'workflow_name', 'source', 'run_id'],
    );
  }
});

test('the scene actions and trigger options mirror the code', () => {
  const actions = byKey(manifest.scene_actions);
  const generate = byKey(actions.get('generate_image').fields);
  assert.deepEqual(values(generate.get('workflow')), [BUILT_IN, ...WORKFLOW_SLOTS]);
  assert.equal(generate.get('workflow').default, BUILT_IN);
  assert.equal(generate.get('prompt').required, true);
  assert.equal(generate.get('wait').default, true);
  assert.equal(actions.get('generate_image').timeout_seconds, 120);
  assert.deepEqual(
    actions.get('generate_image').outputs.map((o) => o.key),
    ['status', 'run_id', 'seed', 'duration_seconds', 'image_url'],
  );
  assert.deepEqual(
    actions.get('stop_generation').fields.map((f) => f.key),
    ['clear_queue'],
  );
  assert.equal(actions.get('stop_generation').outputs, undefined);
  for (const trigger of manifest.scene_triggers) {
    const fields = byKey(trigger.fields);
    assert.deepEqual(
      values(fields.get('source')),
      [SOURCES.WIDGET, SOURCES.COMFYUI],
      'never "scene"',
    );
    assert.deepEqual(values(fields.get('workflow')), [BUILT_IN, ...WORKFLOW_SLOTS]);
  }
  const widgets = byKey(manifest.widgets);
  assert.equal(widgets.get('image').action_timeout_seconds, 30);
  assert.match(source('../src/widgets.js'), /fields/, 'the "Generate" form');
});

test('the configuration mirrors the code', () => {
  const config = byKey(manifest.config_schema);
  const language = config.get('language');
  assert.deepEqual(values(language), [AUTO_LANGUAGE, ...LANGUAGES]);
  assert.equal(language.default, AUTO_LANGUAGE);
  const intro = config.get('intro');
  assert.equal(intro.type, 'section');
  assert.ok(intro.links.every((link) => link.url.startsWith('https://')));
  assert.match(intro.description.en, /--listen/);
  assert.deepEqual(values(config.get('sampler')), SAMPLERS);
  assert.deepEqual(values(config.get('scheduler')), SCHEDULERS);
  assert.equal(config.get('sampler').default, SAMPLERS[0]);
  assert.equal(config.get('scheduler').default, SCHEDULERS[0]);
  for (const [key, range] of [
    ['width', SIZE],
    ['height', SIZE],
    ['steps', STEPS],
    ['cfg', CFG],
  ]) {
    const field = config.get(key);
    assert.deepEqual(
      [field.type, field.min, field.max, field.default],
      ['number', range.min, range.max, range.default],
      key,
    );
  }
  assert.equal(config.get('negative_prompt').default, DEFAULT_NEGATIVE);
  for (const slot of WORKFLOW_SLOTS) {
    assert.equal(config.get(slot).type, 'string', slot);
    assert.equal(config.get(`${slot}_name`).type, 'string', `${slot}_name`);
  }
  assert.deepEqual(
    [config.get('follow_all').type, config.get('follow_all').default],
    ['boolean', true],
  );
  assert.match(config.get('workflows_section').description.en, /\{\{prompt\}\}/);
});

test('limits of the store: counts, timeouts, sizes, no secret in widget settings', () => {
  assert.ok(manifest.actions.length <= 10);
  assert.ok(manifest.widgets.length >= 1 && manifest.widgets.length <= 5);
  assert.ok(manifest.scene_triggers.length <= 20 && manifest.scene_actions.length <= 20);
  for (const trigger of manifest.scene_triggers) {
    assert.ok((trigger.fields ?? []).length <= 10 && trigger.variables.length <= 20, trigger.key);
    assert.ok(trigger.key.length <= 40);
  }
  for (const action of [...manifest.scene_actions, ...manifest.actions]) {
    assert.ok(action.timeout_seconds >= 5 && action.timeout_seconds <= 120, action.key);
  }
  for (const widget of manifest.widgets) {
    for (const setting of widget.settings ?? []) {
      assert.ok(!['secret', 'oauth2', 'account_link'].includes(setting.type));
    }
  }
  const size = statSync(new URL('../gladys-assistant-integration.json', import.meta.url)).size;
  assert.ok(size < 100 * 1024, `${size} bytes`);
  const cover = readFileSync(new URL('../cover.jpg', import.meta.url));
  assert.ok(cover.length < 150 * 1024, `cover.jpg: ${cover.length} bytes`);
  assert.equal(cover.readUInt16BE(0), 0xffd8, 'cover.jpg is a JPEG');
});

test('catalog keywords of Gladys 5.3.0, used everywhere: no countries', () => {
  const keywords = manifest.keywords.map((keyword) => keyword.trim().toLowerCase());
  assert.ok(keywords.length >= 1 && keywords.length <= 10, 'one to ten keywords');
  keywords.forEach((keyword) => assert.ok(keyword.length >= 2 && keyword.length <= 30, keyword));
  assert.equal(new Set(keywords).size, keywords.length, 'unique once trimmed and lowercased');
  assert.equal(manifest.countries, undefined);
});
