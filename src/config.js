// -----------------------------------------------------------------------------
// Configuration of the ComfyUI integration.
//
// Fields of the config_schema:
//   - `server_url`        address of the ComfyUI server ("http://192.168.1.20:8188");
//   - `access_token`      optional Bearer token, for a server behind an
//                         authenticating reverse proxy (a secret: never logged);
//   - `checkpoint`        checkpoint of the built-in workflow (empty: the first
//                         one of the server);
//   - `width`, `height`, `steps`, `cfg`, `sampler`, `scheduler`,
//     `negative_prompt`   the other settings of the built-in workflow;
//   - `workflow_N_name`, `workflow_N` (N = 1, 2, 3)  the user's own workflows,
//                         exported with "Export (API)";
//   - `follow_all`        also show (and fire the triggers of) the images made
//                         from ComfyUI itself or by other tools;
//   - `language`          language of the texts Gladys does not ask for in a
//                         language (feature names, status): `auto` follows the
//                         last widget request, guessed from the timezone first.
//
// Internal key, outside the config_schema (stored with setConfig):
//   - `last_language`  language of the last widget request.
// -----------------------------------------------------------------------------

import { isLanguage } from './i18n.js';
import { SAMPLERS, SCHEDULERS } from './workflow.js';

const SIZE = { min: 64, max: 2048, default: 1024 };
const STEPS = { min: 1, max: 150, default: 25 };
const CFG = { min: 1, max: 30, default: 7 };
const DEFAULT_NEGATIVE = 'blurry, low quality, watermark, text';
const WORKFLOW_SLOTS = ['workflow_1', 'workflow_2', 'workflow_3'];
const BUILT_IN = 'built_in';
const AUTO_LANGUAGE = 'auto';
const INTERNAL_KEYS = { language: 'last_language' };

const text = (value) =>
  typeof value === 'string' || typeof value === 'number' ? String(value).trim() : '';

/**
 * @description A number of the configuration, bounded (the default when absent).
 * @param {unknown} value - The value.
 * @param {{min: number, max: number, default: number}} range - The range.
 * @param {boolean} [integer] - Round it.
 * @returns {number} The number.
 */
function bounded(value, range, integer = true) {
  if (value === undefined || value === null || value === '') return range.default;
  const n = Number(value);
  if (!Number.isFinite(n)) return range.default;
  const clamped = Math.max(range.min, Math.min(range.max, n));
  return integer ? Math.round(clamped) : Math.round(clamped * 10) / 10;
}

/**
 * @description A width or height: a multiple of 8 (what the latent space needs).
 * @param {unknown} value - The value.
 * @returns {number} Pixels.
 */
const size = (value) => Math.round(bounded(value, SIZE) / 8) * 8;

/**
 * @description Normalize the raw config object from the host API.
 * @param {object} [rawConfig] - The raw config values.
 * @returns {object} The config.
 */
function normalizeConfig(rawConfig = {}) {
  const config = rawConfig ?? {};
  return {
    serverUrl: text(config.server_url),
    accessToken: text(config.access_token),
    checkpoint: text(config.checkpoint),
    width: size(config.width),
    height: size(config.height),
    steps: bounded(config.steps, STEPS),
    cfg: bounded(config.cfg, CFG, false),
    sampler: SAMPLERS.includes(config.sampler) ? config.sampler : SAMPLERS[0],
    scheduler: SCHEDULERS.includes(config.scheduler) ? config.scheduler : SCHEDULERS[0],
    negativePrompt:
      config.negative_prompt === undefined || config.negative_prompt === null
        ? DEFAULT_NEGATIVE
        : text(config.negative_prompt),
    workflows: WORKFLOW_SLOTS.map((slot, index) => ({
      slot,
      name: text(config[`${slot}_name`]).slice(0, 40) || `Workflow ${index + 1}`,
      source: typeof config[slot] === 'string' ? config[slot] : '',
    })),
    followAll: config.follow_all !== false,
    language: isLanguage(config.language) ? config.language : AUTO_LANGUAGE,
  };
}

// Timezones of the countries speaking one of the languages of the
// integration; any other one is English. A guess for the first devices only:
// the first widget shown gives the real language.
const TIMEZONE_LANGUAGES = {
  fr: [
    'Europe/Paris',
    'Europe/Monaco',
    'Europe/Brussels',
    'Europe/Luxembourg',
    'Indian/Reunion',
    'Indian/Mayotte',
    'America/Guadeloupe',
    'America/Martinique',
    'America/Cayenne',
    'America/Miquelon',
    'Pacific/Noumea',
    'Pacific/Tahiti',
    'America/Montreal',
    'Africa/Abidjan',
    'Africa/Dakar',
    'Africa/Casablanca',
    'Africa/Algiers',
    'Africa/Tunis',
  ],
  de: ['Europe/Berlin', 'Europe/Busingen', 'Europe/Vienna', 'Europe/Zurich', 'Europe/Vaduz'],
  es: [
    'Europe/Madrid',
    'Atlantic/Canary',
    'Africa/Ceuta',
    'America/Mexico_City',
    'America/Bogota',
    'America/Lima',
    'America/Santiago',
    'America/Caracas',
    'America/Montevideo',
    'America/Asuncion',
    'America/La_Paz',
    'America/Guayaquil',
    'America/Havana',
    'America/Panama',
    'America/Costa_Rica',
    'America/Guatemala',
    'America/Santo_Domingo',
    'America/Puerto_Rico',
  ],
};

/**
 * @description The language guessed from a timezone, before any widget.
 * @param {string} timezone - IANA timezone of Gladys.
 * @returns {string} en, fr, de or es.
 * @example
 * guessLanguage('Europe/Paris'); // -> 'fr'
 */
function guessLanguage(timezone) {
  const zone = String(timezone ?? '');
  if (zone.startsWith('America/Argentina/')) return 'es';
  const found = Object.entries(TIMEZONE_LANGUAGES).find(([, zones]) => zones.includes(zone));
  return found ? found[0] : 'en';
}

/**
 * @description The stored language of the last widget request.
 * @param {object} [rawConfig] - The raw config values.
 * @param {string|null} fallback - The language when nothing valid is stored.
 * @returns {string|null} The language.
 */
function readLanguage(rawConfig, fallback) {
  const language = (rawConfig ?? {})[INTERNAL_KEYS.language];
  return isLanguage(language) ? language : fallback;
}

/**
 * @description The timezone of Gladys (TZ, set by the supervisor).
 * @returns {string} IANA timezone.
 */
function resolveTimezone() {
  return process.env.TZ || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
}

export {
  SIZE,
  STEPS,
  CFG,
  DEFAULT_NEGATIVE,
  WORKFLOW_SLOTS,
  BUILT_IN,
  AUTO_LANGUAGE,
  INTERNAL_KEYS,
  normalizeConfig,
  guessLanguage,
  readLanguage,
  resolveTimezone,
};
