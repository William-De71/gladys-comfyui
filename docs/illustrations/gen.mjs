// Widget contents for the generated illustrations, built by the real code of
// the integration: the app itself (src/app.js) wired to the fake Gladys of the
// SDK and the fake ComfyUI client of the tests (test/helpers/fixtures.js), on
// a made-up Friday, 4 December 2026 in Paris. Five images were asked from the
// dashboard form (one failed), a sixth is being generated at 42 %.
// The pictures themselves are simple landscapes drawn here in SVG (no image
// model): they stand for the images ComfyUI would make. Never real data.
// Written as JSON for render.js: node gen.mjs <repo> <out.json>

import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const [repo, out] = process.argv.slice(2);
const load = (file) => import(pathToFileURL(join(repo, file)).href);
const { createApp } = await load('src/app.js');
const { LANGUAGES } = await load('src/i18n.js');
const { imageKey } = await load('src/widgets.js');
const { fakeApi, historyEntry, FLUX_WORKFLOW, T0 } = await load('test/helpers/fixtures.js');
const { createFakeGladys } = await import(
  pathToFileURL(join(repo, 'node_modules/@gladysassistant/integration-sdk/lib/testing.js')).href
);

const manifest = JSON.parse(readFileSync(join(repo, 'gladys-assistant-integration.json'), 'utf8'));
const WIDGET_KEYS = ['image', 'history', 'server'];
const MINUTE = 60 * 1000;

// What the user typed, in their language: [prompt per language, workflow,
// seconds, outcome, scene].
const RUNS = [
  [
    {
      en: 'Mountain lake at dawn, mist, soft light',
      fr: "Lac de montagne à l'aube, brume, lumière douce",
      de: 'Bergsee im Morgengrauen, Nebel, weiches Licht',
      es: 'Lago de montaña al amanecer, niebla, luz suave',
    },
    'built_in',
    11.2,
    'success',
    'lake',
  ],
  [
    {
      en: 'A lighthouse at night under the stars',
      fr: 'Un phare la nuit sous les étoiles',
      de: 'Ein Leuchtturm nachts unter den Sternen',
      es: 'Un faro de noche bajo las estrellas',
    },
    'workflow_1',
    27.5,
    'success',
    'lighthouse',
  ],
  [
    {
      en: 'Autumn forest, orange sun, watercolour',
      fr: "Forêt d'automne, soleil orangé, aquarelle",
      de: 'Herbstwald, orange Sonne, Aquarell',
      es: 'Bosque de otoño, sol naranja, acuarela',
    },
    'built_in',
    9.6,
    'success',
    'forest',
  ],
  [
    {
      en: 'Giant portrait of the cat, 4K',
      fr: 'Portrait géant du chat, 4K',
      de: 'Riesiges Porträt der Katze, 4K',
      es: 'Retrato gigante del gato, 4K',
    },
    'workflow_1',
    3.1,
    'error',
    null,
  ],
  [
    {
      en: 'Our house under the snow at sunset',
      fr: 'Notre maison sous la neige au coucher du soleil',
      de: 'Unser Haus im Schnee bei Sonnenuntergang',
      es: 'Nuestra casa bajo la nieve al atardecer',
    },
    'built_in',
    9.8,
    'success',
    'house',
  ],
];
const CURRENT = {
  en: 'Sunflowers field, summer evening',
  fr: 'Champ de tournesols, soir d’été',
  de: 'Sonnenblumenfeld, Sommerabend',
  es: 'Campo de girasoles, tarde de verano',
};

// --- The pictures (16:9, drawn shapes) ----------------------------------------

const svg = (body) =>
  `data:image/svg+xml;base64,${Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 450" width="800" height="450">${body}</svg>`,
  ).toString('base64')}`;
const sky = (id, top, bottom) =>
  `<defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${top}"/><stop offset="1" stop-color="${bottom}"/></linearGradient></defs><rect width="800" height="450" fill="url(#${id})"/>`;

const SCENES = {
  house: svg(
    `${sky('s', '#4b3b8f', '#f6a15d')}<circle cx="590" cy="250" r="70" fill="#ffd27a" opacity=".9"/>` +
      `<path d="M0 300 Q200 250 400 290 T800 270 V450 H0Z" fill="#eef3fb"/><path d="M0 360 Q250 320 500 355 T800 340 V450 H0Z" fill="#dfe7f5"/>` +
      `<rect x="250" y="250" width="150" height="95" fill="#7a4b33"/><path d="M235 255 L325 190 L415 255Z" fill="#f4f7fc"/>` +
      `<rect x="275" y="280" width="30" height="28" fill="#ffcf6e"/><rect x="345" y="280" width="30" height="28" fill="#ffcf6e"/><rect x="312" y="300" width="25" height="45" fill="#4a2c1f"/>` +
      `<path d="M520 345 L560 250 L600 345Z" fill="#2f5d50"/><path d="M535 300 L560 240 L585 300Z" fill="#f4f7fc"/>`,
  ),
  lighthouse: svg(
    `${sky('s', '#0b1433', '#22306b')}${Array.from({ length: 40 }, (_, i) => `<circle cx="${(i * 197) % 800}" cy="${(i * 89) % 250}" r="${1 + (i % 3) * 0.6}" fill="#fff" opacity=".8"/>`).join('')}` +
      `<path d="M440 160 L800 80 L800 200Z" fill="#fff6b0" opacity=".25"/><rect y="320" width="800" height="130" fill="#13224a"/>` +
      `<path d="M330 330 L360 150 L410 150 L440 330Z" fill="#e9edf5"/><rect x="345" y="210" width="80" height="22" fill="#c8323a"/><rect x="338" y="270" width="94" height="22" fill="#c8323a"/>` +
      `<rect x="362" y="122" width="46" height="30" fill="#fff6b0"/><path d="M355 122 L385 100 L415 122Z" fill="#c8323a"/><path d="M280 335 Q385 310 500 335 V450 H280Z" fill="#2a2f3a"/>`,
  ),
  forest: svg(
    `${sky('s', '#f7c873', '#f2865e')}<circle cx="400" cy="200" r="90" fill="#ff7a3d" opacity=".85"/>` +
      Array.from({ length: 14 }, (_, i) => {
        const x = i * 60 - 10;
        const h = 150 + ((i * 37) % 80);
        const color = ['#b5462a', '#d9772b', '#8a3b22', '#e09a32'][i % 4];
        return `<path d="M${x} 450 L${x + 45} ${450 - h} L${x + 90} 450Z" fill="${color}" opacity=".92"/>`;
      }).join(''),
  ),
  lake: svg(
    `${sky('s', '#9fb6d9', '#f3d6c4')}<path d="M0 260 L150 120 L280 240 L420 90 L600 250 L700 170 L800 250 V300 H0Z" fill="#5c6f8f"/>` +
      `<path d="M380 130 L420 90 L455 125Z" fill="#f4f7fc"/><rect y="290" width="800" height="160" fill="#8fb1cf"/>` +
      `<path d="M0 300 L150 400 L280 320 L420 430 L600 310 L700 360 L800 310" stroke="#c9d9ea" stroke-width="3" fill="none" opacity=".6"/>` +
      `<rect y="270" width="800" height="40" fill="#fff" opacity=".35"/>`,
  ),
};

// --- One language ------------------------------------------------------------------

/**
 * @description One language: the five runs, the one in progress, the widgets.
 * @param {string} language - Language.
 * @returns {Promise<{contents: object, images: object}>} The widget contents and the pictures by key.
 */
async function contents(language) {
  const clock = { now: T0 - 3 * 60 * MINUTE };
  const api = fakeApi();
  const gladys = createFakeGladys({
    config: {
      server_url: '192.168.1.20:8188',
      workflow_1_name: 'Flux portrait',
      workflow_1: JSON.stringify(FLUX_WORKFLOW),
      language,
    },
  });
  const app = createApp(gladys, {
    api,
    now: () => clock.now,
    statePath: null,
    tickMs: 0,
    timezone: 'Europe/Paris',
  });
  await gladys.connect();
  for (const device of gladys.fake.discoveredDevices) await gladys.fake.deviceCreated(device);
  api.socket().open();
  await app.idle();

  const images = {};
  for (const [prompts, workflow, seconds, outcome, scene] of RUNS) {
    await gladys.fake.widgetAction(
      'image',
      'generate',
      {},
      { values: { prompt: prompts[language], workflow } },
    );
    const { promptId } = api.prompts.at(-1);
    clock.now += 25 * MINUTE;
    api.entries[promptId] = historyEntry({
      status: outcome,
      start: clock.now - seconds * 1000,
      seconds,
    });
    api
      .socket()
      .message({ type: 'status', data: { status: { exec_info: { queue_remaining: 0 } } } });
    await app.idle();
    if (scene) images[imageKey(promptId)] = SCENES[scene];
  }
  // The run in progress, and one waiting behind it.
  clock.now = T0 - MINUTE;
  await gladys.fake.widgetAction(
    'image',
    'generate',
    {},
    { values: { prompt: CURRENT[language] } },
  );
  const { promptId } = api.prompts.at(-1);
  api.socket().message({ type: 'status', data: { status: { exec_info: { queue_remaining: 2 } } } });
  api.socket().message({ type: 'execution_start', data: { prompt_id: promptId } });
  api.socket().message({ type: 'progress', data: { prompt_id: promptId, value: 10, max: 24 } });
  await app.idle();
  clock.now = T0;

  const result = {};
  for (const key of WIDGET_KEYS) {
    result[key] = (await gladys.fake.widgetGet(key, { language, settings: {} })).data.content;
  }
  await gladys.fake.shutdown();
  return { contents: result, images };
}

const all = {};
const images = {};
for (const language of LANGUAGES) {
  const one = await contents(language);
  all[language] = one.contents;
  Object.assign(images, one.images);
}

const card = (key) => {
  const widget = manifest.widgets.find((item) => item.key === key);
  return { icon: widget.icon, label: widget.label };
};
writeFileSync(
  out,
  JSON.stringify({
    contents: all,
    images,
    cards: Object.fromEntries(WIDGET_KEYS.map((key) => [key, card(key)])),
  }),
);
