// The server device: features, states, the rules of Discovery (section 2 bis
// of the integration prompt), checked on the payload Gladys receives.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEVICE_FEATURE_CATEGORIES as CATEGORIES,
  DEVICE_FEATURE_TYPES as TYPES,
  DEVICE_FEATURE_UNITS as UNITS,
} from '@gladysassistant/integration-sdk';
import {
  buildDevice,
  buildStates,
  discoverySignature,
  FEATURE_KEYS,
  STATUSES,
} from '../src/device.js';
import { LANGUAGES } from '../src/i18n.js';

const gladys = {
  externalIds: (type, id) => ({
    device: `ext:t:${type}:${id}`,
    feature: (key) => `ext:t:${type}:${id}:${key}`,
  }),
};
const MODEL = { host: '192.168.1.20:8188', version: '0.47.0' };
const known = (object) =>
  new Set(Object.values(object).flatMap((v) => (typeof v === 'object' ? Object.values(v) : [v])));

test('one device, never polled, 4 features with every field Gladys requires', () => {
  const device = buildDevice(gladys, MODEL, 'en');
  assert.equal(device.external_id, 'ext:t:server:comfyui');
  assert.equal(device.name, 'ComfyUI');
  assert.equal(device.should_poll, false);
  assert.equal(device.poll_frequency, undefined, 'no onPoll: no poll_frequency');
  assert.deepEqual(device.params, [{ name: 'COMFYUI_HOST', value: '192.168.1.20:8188' }]);
  assert.deepEqual(FEATURE_KEYS, ['image', 'status', 'queue', 'last_duration']);
  for (const feature of device.features) {
    for (const key of ['min', 'max', 'read_only', 'has_feedback']) {
      assert.notEqual(feature[key], undefined, `${feature.external_id}.${key}`);
    }
    assert.ok(known(CATEGORIES).has(feature.category), feature.category);
    assert.ok(known(TYPES).has(feature.type), feature.type);
    assert.equal(feature.read_only, true);
    assert.ok(feature.name.length > 0 && feature.name.length <= 100);
  }
  const byKey = Object.fromEntries(device.features.map((f) => [f.external_id.split(':').pop(), f]));
  assert.deepEqual(
    [byKey.image.category, byKey.image.type],
    [CATEGORIES.CAMERA, TYPES.CAMERA.IMAGE],
  );
  assert.deepEqual(
    [byKey.queue.category, byKey.queue.type, byKey.queue.unit],
    [CATEGORIES.COUNTER_SENSOR, TYPES.SENSOR.INTEGER, undefined],
  );
  assert.deepEqual(
    [byKey.last_duration.category, byKey.last_duration.unit],
    [CATEGORIES.DURATION, UNITS.SECONDS],
  );
  assert.equal(buildDevice(gladys, { host: 'h' }, 'en').model, 'ComfyUI');
});

test('the states: status as text, queue and duration as numbers, never the image', () => {
  const states = buildStates(gladys, { status: 'running', queue: 3, lastDuration: 12.3 }, 'fr');
  assert.deepEqual(states, [
    { device_feature_external_id: 'ext:t:server:comfyui:status', text: 'Génération en cours' },
    { device_feature_external_id: 'ext:t:server:comfyui:queue', state: 3 },
    { device_feature_external_id: 'ext:t:server:comfyui:last_duration', state: 12.3 },
  ]);
  assert.deepEqual(
    buildStates(gladys, { status: 'weird', queue: null, lastDuration: null }, 'en'),
    [],
  );
  for (const status of STATUSES) {
    for (const language of LANGUAGES) {
      const [state] = buildStates(gladys, { status }, language);
      assert.ok(state.text.length > 0 && state.text.length <= 40, `${status}.${language}`);
    }
  }
});

test('the names follow the language; the signature sees a new version', () => {
  const names = (language) => buildDevice(gladys, MODEL, language).features.map((f) => f.name);
  assert.deepEqual(names('de'), [
    'Letztes Bild',
    'Status',
    'Warteschlange',
    'Dauer der letzten Generierung',
  ]);
  assert.notEqual(names('fr')[0], names('en')[0]);
  assert.notEqual(
    discoverySignature(gladys, MODEL, 'en'),
    discoverySignature(gladys, { ...MODEL, version: '0.48.0' }, 'en'),
  );
  assert.equal(
    discoverySignature(gladys, MODEL, 'en'),
    discoverySignature(gladys, { ...MODEL }, 'en'),
  );
});
