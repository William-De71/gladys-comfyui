// -----------------------------------------------------------------------------
// One Gladys device for the ComfyUI server of the configuration:
//
//   key            category / type            unit     notes
//   image          camera / image             -        the last image generated
//                                                      (publishCameraImage, ≤ 150 KB JPEG)
//   status         text / text                -        "Idle", "Generating…", "Offline"
//   queue          counter-sensor / integer   -        runs running + waiting
//   last_duration  duration / decimal         seconds  of the last finished run
//
// The camera feature lets the core's "send camera image" scene action and the
// dashboard camera widget show the result of a generation.
// The feature keys, categories, types, units and bounds are forever (the
// Discovery "Update" button compares them): see test/structure.test.js.
// -----------------------------------------------------------------------------

import {
  DEVICE_FEATURE_CATEGORIES as CATEGORIES,
  DEVICE_FEATURE_TYPES as TYPES,
  DEVICE_FEATURE_UNITS as UNITS,
} from '@gladysassistant/integration-sdk';
import { t } from './i18n.js';

const DEVICE_TYPE = 'server';
const DEVICE_ID = 'comfyui';
const STATUSES = ['idle', 'running', 'offline', 'unconfigured', 'refused'];

const readOnly = { read_only: true, has_feedback: false };

// Order = order of the features in Gladys. `value` gives the state from the
// model `{ status, queue, lastDuration }` (null: nothing to publish).
const FEATURES = [
  {
    key: 'image',
    category: CATEGORIES.CAMERA,
    type: TYPES.CAMERA.IMAGE,
    min: 0,
    max: 0,
    ...readOnly,
    value: () => null,
  },
  {
    key: 'status',
    category: CATEGORIES.TEXT,
    type: TYPES.TEXT.TEXT,
    min: 0,
    max: 0,
    ...readOnly,
    value: (m, language) =>
      STATUSES.includes(m.status) ? t(`device_${m.status}`, language) : null,
  },
  {
    key: 'queue',
    category: CATEGORIES.COUNTER_SENSOR,
    type: TYPES.SENSOR.INTEGER,
    min: 0,
    max: 1000,
    ...readOnly,
    value: (m) => (Number.isFinite(m.queue) ? m.queue : null),
  },
  {
    key: 'last_duration',
    category: CATEGORIES.DURATION,
    type: TYPES.DURATION.DECIMAL,
    unit: UNITS.SECONDS,
    min: 0,
    max: 86400,
    ...readOnly,
    value: (m) => (Number.isFinite(m.lastDuration) ? m.lastDuration : null),
  },
];
const FEATURE_KEYS = FEATURES.map((feature) => feature.key);

/**
 * @description The ids of the server device.
 * @param {object} gladys - The Gladys client (externalIds).
 * @returns {{ device: string, feature: Function }} The ids.
 */
function idsOf(gladys) {
  return gladys.externalIds(DEVICE_TYPE, DEVICE_ID);
}

/**
 * @description The Discovery payload of the server.
 * @param {object} gladys - The Gladys client.
 * @param {object} model - `{ host, version }`.
 * @param {string} language - Language of the feature names.
 * @returns {object} The device.
 */
function buildDevice(gladys, model, language = 'en') {
  const ids = idsOf(gladys);
  return {
    name: 'ComfyUI',
    external_id: ids.device,
    model: model.version ? `ComfyUI ${model.version}`.slice(0, 100) : 'ComfyUI',
    should_poll: false,
    params: [{ name: 'COMFYUI_HOST', value: String(model.host ?? '').slice(0, 200) }],
    features: FEATURES.map((feature) => {
      // eslint-disable-next-line no-unused-vars
      const { key, value, ...fields } = feature;
      return {
        ...fields,
        name: t(`feature_${key}`, language),
        external_id: ids.feature(key),
      };
    }),
  };
}

/**
 * @description The states of the server (the image goes through
 * publishCameraImage, never here).
 * @param {object} gladys - The Gladys client.
 * @param {object} model - `{ status, queue, lastDuration }`.
 * @param {string} language - Language of the text features.
 * @returns {Array<{device_feature_external_id: string, state?: number, text?: string}>} The states.
 */
function buildStates(gladys, model, language = 'en') {
  const ids = idsOf(gladys);
  return FEATURES.flatMap((feature) => {
    const state = feature.value(model, language);
    if (state === null || state === undefined) return [];
    const id = ids.feature(feature.key);
    // A text feature takes `text` (the host API refuses a string `state`).
    return [
      typeof state === 'string'
        ? { device_feature_external_id: id, text: state.slice(0, 200) }
        : { device_feature_external_id: id, state },
    ];
  });
}

/**
 * @description What Discovery would compare: a change republishes the device.
 * @param {object} gladys - The Gladys client.
 * @param {object} model - `{ host, version }`.
 * @param {string} language - Language of the feature names.
 * @returns {string} A signature.
 */
function discoverySignature(gladys, model, language) {
  const device = buildDevice(gladys, model, language);
  return JSON.stringify([device.model, device.params, device.features.map((f) => f.name)]);
}

export {
  DEVICE_TYPE,
  DEVICE_ID,
  STATUSES,
  FEATURES,
  FEATURE_KEYS,
  idsOf,
  buildDevice,
  buildStates,
  discoverySignature,
};
