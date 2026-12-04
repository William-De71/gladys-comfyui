// -----------------------------------------------------------------------------
// ComfyUI workflows in the API format (the JSON "Export (API)" saves, and what
// POST /prompt takes): an object whose keys are node ids and whose values are
// `{ class_type, inputs }`; an input is a literal or a link `[nodeId, slot]`.
//
//   - the built-in text-to-image workflow (checkpoint → two text encodings →
//     KSampler → VAE decode → SaveImage), the graph ComfyUI ships as its
//     default workflow;
//   - the user's own workflows (pasted in the configuration): the text goes
//     where the workflow says `{{prompt}}` / `{{negative_prompt}}`, or else in
//     the text encoders wired to the `positive` / `negative` inputs of the
//     samplers; every `seed` / `noise_seed` gets the seed of the run;
//   - a small preview branch (scale to 0.25 megapixel → PreviewImage, in the
//     temp folder of ComfyUI) so the image Gladys shows always fits the
//     150 KB of a camera image;
//   - reading a history entry: status, duration, error, images.
//
// Pure functions only: no network, no clock (tests).
// -----------------------------------------------------------------------------

const PLACEHOLDERS = { prompt: '{{prompt}}', negative: '{{negative_prompt}}' };
// Inputs holding a text to encode, in the core text encoders (CLIPTextEncode,
// CLIPTextEncodeSDXL, CLIPTextEncodeFlux, CLIPTextEncodeSD3, TextEncodeQwen…).
const TEXT_INPUTS = ['text', 'text_g', 'text_l', 'clip_l', 't5xxl', 'clip_g', 'prompt'];
const SEED_INPUTS = ['seed', 'noise_seed'];
// Inputs a conditioning goes through between a sampler and its text encoder
// (FluxGuidance, ConditioningZeroOut, ConditioningCombine…).
const CONDITIONING_INPUTS = ['conditioning', 'conditioning_1', 'conditioning_to', 'positive'];
const MAX_DEPTH = 6;
// The seeds ComfyUI accepts go up to 2^64 - 1; JSON numbers stay exact below 2^53.
const MAX_SEED = Number.MAX_SAFE_INTEGER;
// The nodes of the preview branch, never ids a user workflow could use.
const PREVIEW_NODES = { scale: 'gladys_preview_scale', save: 'gladys_preview' };
const PREVIEW_MEGAPIXELS = 0.25;
const OUTPUT_NODES = ['SaveImage', 'PreviewImage'];

const SAMPLERS = [
  'euler',
  'euler_ancestral',
  'heun',
  'dpm_2',
  'dpmpp_2m',
  'dpmpp_2m_sde',
  'dpmpp_sde',
  'dpmpp_3m_sde',
  'ddim',
  'uni_pc',
  'lcm',
];
const SCHEDULERS = ['normal', 'karras', 'exponential', 'sgm_uniform', 'simple', 'beta'];

const isObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const isLink = (value) =>
  Array.isArray(value) &&
  value.length === 2 &&
  (typeof value[0] === 'string' || typeof value[0] === 'number') &&
  Number.isInteger(value[1]);

/**
 * @description A random seed for a run.
 * @param {Function} [random] - `() => [0, 1)` (tests).
 * @returns {number} A seed.
 */
function randomSeed(random = Math.random) {
  return Math.floor(random() * 2 ** 48);
}

/**
 * @description A seed asked by a scene or a widget: a whole number from 0, or
 * null for a random one (empty, negative, not a number).
 * @param {unknown} value - The value.
 * @returns {number|null} The seed.
 */
function readSeed(value) {
  if (value === undefined || value === null || value === '') return null;
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.min(Math.floor(n), MAX_SEED);
}

/**
 * @description The built-in text-to-image workflow.
 * @param {object} options - Options.
 * @param {string} options.checkpoint - The checkpoint file (models/checkpoints).
 * @param {string} options.prompt - The text.
 * @param {string} [options.negative] - What to avoid.
 * @param {number} options.seed - The seed.
 * @param {number} [options.width] - Width (px).
 * @param {number} [options.height] - Height (px).
 * @param {number} [options.steps] - Sampling steps.
 * @param {number} [options.cfg] - CFG scale.
 * @param {string} [options.sampler] - Sampler.
 * @param {string} [options.scheduler] - Scheduler.
 * @returns {object} The workflow (API format).
 */
function builtInWorkflow({
  checkpoint,
  prompt,
  negative = '',
  seed,
  width = 1024,
  height = 1024,
  steps = 25,
  cfg = 7,
  sampler = 'euler',
  scheduler = 'normal',
}) {
  return {
    4: { class_type: 'CheckpointLoaderSimple', inputs: { ckpt_name: checkpoint } },
    5: { class_type: 'EmptyLatentImage', inputs: { width, height, batch_size: 1 } },
    6: { class_type: 'CLIPTextEncode', inputs: { text: prompt, clip: ['4', 1] } },
    7: { class_type: 'CLIPTextEncode', inputs: { text: negative, clip: ['4', 1] } },
    3: {
      class_type: 'KSampler',
      inputs: {
        model: ['4', 0],
        seed,
        steps,
        cfg,
        sampler_name: sampler,
        scheduler,
        positive: ['6', 0],
        negative: ['7', 0],
        latent_image: ['5', 0],
        denoise: 1,
      },
    },
    8: { class_type: 'VAEDecode', inputs: { samples: ['3', 0], vae: ['4', 2] } },
    9: { class_type: 'SaveImage', inputs: { images: ['8', 0], filename_prefix: 'Gladys' } },
  };
}

/**
 * @description Read a workflow pasted in the configuration.
 * @param {string} text - The JSON.
 * @returns {{ok: true, workflow: object}|{ok: false, error: string}} The
 *   workflow, or why it is refused: `empty`, `json`, `ui_format` (saved with
 *   "Save" instead of "Export (API)"), `not_api`.
 */
function parseWorkflow(text) {
  const source = typeof text === 'string' ? text.trim() : '';
  if (!source) return { ok: false, error: 'empty' };
  let parsed;
  try {
    parsed = JSON.parse(source);
  } catch {
    return { ok: false, error: 'json' };
  }
  if (!isObject(parsed)) return { ok: false, error: 'not_api' };
  // The UI format: { nodes: [...], links: [...], ... }.
  if (Array.isArray(parsed.nodes) && (Array.isArray(parsed.links) || 'last_node_id' in parsed)) {
    return { ok: false, error: 'ui_format' };
  }
  // Some tools wrap the API workflow: { prompt: {...} }.
  const graph =
    isObject(parsed.prompt) && !('class_type' in parsed.prompt) ? parsed.prompt : parsed;
  const nodes = Object.values(graph);
  if (
    nodes.length === 0 ||
    !nodes.every((node) => isObject(node) && typeof node.class_type === 'string')
  ) {
    return { ok: false, error: 'not_api' };
  }
  return { ok: true, workflow: graph };
}

/**
 * @description The node a link comes from, and follow the conditioning chain
 * up to the text encoders.
 * @param {object} graph - The workflow.
 * @param {unknown} link - An input value.
 * @param {number} depth - Steps already followed.
 * @returns {string[]} The ids of the text encoders found.
 */
function encodersOf(graph, link, depth = 0) {
  if (!isLink(link) || depth > MAX_DEPTH) return [];
  const id = String(link[0]);
  const node = graph[id];
  if (!isObject(node) || !isObject(node.inputs)) return [];
  const hasText = TEXT_INPUTS.some((key) => typeof node.inputs[key] === 'string');
  if (hasText) return [id];
  return CONDITIONING_INPUTS.flatMap((key) => encodersOf(graph, node.inputs[key], depth + 1));
}

/**
 * @description Where a node takes the conditioning of what to draw: the
 * `positive` input of the samplers (KSampler, CFGGuider…), or the
 * `conditioning` of a guider (BasicGuider of the Flux workflows).
 * @param {object} node - A node.
 * @returns {Array} The links.
 */
function positiveLinks(node) {
  const links = [node.inputs.positive];
  if (/Guider$/.test(String(node.class_type))) links.push(node.inputs.conditioning);
  return links.filter(isLink);
}

/**
 * @description Put the text of a run in a workflow (copied, never changed in
 * place).
 * @param {object} workflow - The workflow (API format).
 * @param {object} options - Options.
 * @param {string} options.prompt - The text.
 * @param {string} [options.negative] - What to avoid ('' keeps the workflow's).
 * @param {number} options.seed - The seed of the run.
 * @returns {{workflow: object, prompts: number, negatives: number, seeds: number}}
 *   The workflow and how many inputs were set (0 prompts: nowhere to write).
 */
function prepareWorkflow(workflow, { prompt, negative = '', seed }) {
  const graph = structuredClone(workflow);
  let prompts = 0;
  let negatives = 0;
  let seeds = 0;

  // 1. The placeholders, wherever the user wrote them.
  for (const node of Object.values(graph)) {
    if (!isObject(node.inputs)) continue;
    for (const [key, value] of Object.entries(node.inputs)) {
      if (typeof value !== 'string') continue;
      if (value.includes(PLACEHOLDERS.prompt)) {
        node.inputs[key] = value.split(PLACEHOLDERS.prompt).join(prompt);
        prompts += 1;
      }
      if (node.inputs[key].includes(PLACEHOLDERS.negative)) {
        node.inputs[key] = node.inputs[key].split(PLACEHOLDERS.negative).join(negative);
        negatives += 1;
      }
    }
  }

  // 2. No placeholder: the text encoders wired to the samplers.
  if (prompts === 0) {
    const positive = new Set();
    const negativeIds = new Set();
    for (const node of Object.values(graph)) {
      if (!isObject(node.inputs)) continue;
      positiveLinks(node).forEach((link) =>
        encodersOf(graph, link).forEach((id) => positive.add(id)),
      );
      encodersOf(graph, node.inputs.negative).forEach((id) => negativeIds.add(id));
    }
    for (const id of positive) {
      if (negativeIds.has(id)) continue;
      for (const key of TEXT_INPUTS) {
        if (typeof graph[id].inputs[key] === 'string') {
          graph[id].inputs[key] = prompt;
          prompts += 1;
        }
      }
    }
    if (negative && negatives === 0) {
      for (const id of negativeIds) {
        if (positive.has(id)) continue;
        for (const key of TEXT_INPUTS) {
          if (typeof graph[id].inputs[key] === 'string') {
            graph[id].inputs[key] = negative;
            negatives += 1;
          }
        }
      }
    }
  }

  // 3. The seed of every sampler (a link stays a link).
  for (const node of Object.values(graph)) {
    if (!isObject(node.inputs)) continue;
    for (const key of SEED_INPUTS) {
      if (typeof node.inputs[key] === 'number') {
        node.inputs[key] = seed;
        seeds += 1;
      }
    }
  }
  return { workflow: graph, prompts, negatives, seeds };
}

/**
 * @description The images a workflow saves: the `images` input of its first
 * SaveImage node (else PreviewImage).
 * @param {object} workflow - The workflow.
 * @returns {Array|null} The link to the image, or null.
 */
function imageSourceOf(workflow) {
  for (const type of OUTPUT_NODES) {
    const entry = Object.entries(workflow).find(
      ([id, node]) =>
        !Object.values(PREVIEW_NODES).includes(id) &&
        node?.class_type === type &&
        isLink(node.inputs?.images),
    );
    if (entry) return entry[1].inputs.images;
  }
  return null;
}

/**
 * @description Add the preview branch Gladys shows (the user's outputs stay
 * as they are). Without an image output, the workflow is returned unchanged.
 * @param {object} workflow - The workflow (already a copy).
 * @param {object|null} scaleInputs - The inputs ImageScaleToTotalPixels
 *   declares on this server (object_info), null when it lacks the node.
 * @returns {{workflow: object, preview: boolean}} The workflow, and whether
 *   the branch was added.
 */
function addPreviewBranch(workflow, scaleInputs) {
  const source = imageSourceOf(workflow);
  if (!source) return { workflow, preview: false };
  let images = source;
  if (scaleInputs) {
    const inputs = { image: source };
    if ('upscale_method' in scaleInputs) inputs.upscale_method = 'area';
    if ('megapixels' in scaleInputs) inputs.megapixels = PREVIEW_MEGAPIXELS;
    if ('resolution_steps' in scaleInputs) inputs.resolution_steps = 1;
    workflow[PREVIEW_NODES.scale] = { class_type: 'ImageScaleToTotalPixels', inputs };
    images = [PREVIEW_NODES.scale, 0];
  }
  workflow[PREVIEW_NODES.save] = { class_type: 'PreviewImage', inputs: { images } };
  return { workflow, preview: true };
}

/**
 * @description The images of a finished run: the preview branch first, then
 * the saved outputs, then any other image.
 * @param {object} entry - A history entry ({ outputs, status }).
 * @returns {{preview: object|null, output: object|null}} `{ filename,
 *   subfolder, type }` of the image to show and of the saved image.
 */
function imagesOf(entry) {
  const outputs = isObject(entry?.outputs) ? entry.outputs : {};
  const valid = (image) =>
    isObject(image) && typeof image.filename === 'string' && image.filename !== '';
  const pick = (image) => ({
    filename: image.filename,
    subfolder: typeof image.subfolder === 'string' ? image.subfolder : '',
    type: typeof image.type === 'string' ? image.type : 'output',
  });
  const own = (outputs[PREVIEW_NODES.save]?.images ?? []).find(valid);
  const all = Object.entries(outputs)
    .filter(([id]) => id !== PREVIEW_NODES.save)
    .flatMap(([, output]) => (Array.isArray(output?.images) ? output.images : []))
    .filter(valid)
    // Videos and animations are not images Gladys can show.
    .filter((image) => /\.(png|jpe?g|webp)$/i.test(image.filename));
  const saved = all.find((image) => image.type === 'output') ?? all[0] ?? null;
  return {
    preview: own ? pick(own) : saved ? pick(saved) : null,
    output: saved ? pick(saved) : own ? pick(own) : null,
  };
}

/**
 * @description The outcome of a finished run, from its history entry.
 * @param {object} entry - A history entry.
 * @returns {{status: string, startedAt: number|null, endedAt: number|null,
 *   duration: number|null, error: string|null, nodeType: string|null}} The
 *   outcome; status `success`, `error`, `interrupted` or `running`.
 */
function outcomeOf(entry) {
  const status = isObject(entry?.status) ? entry.status : {};
  const messages = Array.isArray(status.messages) ? status.messages : [];
  const at = (name) => {
    const message = messages.find((item) => Array.isArray(item) && item[0] === name);
    const timestamp = Number(message?.[1]?.timestamp);
    return Number.isFinite(timestamp) && timestamp > 0 ? timestamp : null;
  };
  const startedAt = at('execution_start');
  const endedAt =
    at('execution_success') ?? at('execution_error') ?? at('execution_interrupted') ?? null;
  const failure = messages.find((item) => Array.isArray(item) && item[0] === 'execution_error');
  const interrupted = messages.some(
    (item) => Array.isArray(item) && item[0] === 'execution_interrupted',
  );
  let result = 'running';
  if (status.status_str === 'success' || (status.completed === true && !failure)) {
    result = 'success';
  } else if (interrupted) {
    result = 'interrupted';
  } else if (status.status_str === 'error' || failure) {
    result = 'error';
  }
  const details = isObject(failure?.[1]) ? failure[1] : {};
  return {
    status: result,
    startedAt,
    endedAt,
    duration:
      startedAt !== null && endedAt !== null && endedAt >= startedAt
        ? Math.round((endedAt - startedAt) / 100) / 10
        : null,
    error:
      result === 'error'
        ? String(details.exception_message ?? details.exception_type ?? 'error')
            .trim()
            .slice(0, 300)
        : result === 'interrupted'
          ? 'interrupted'
          : null,
    nodeType: typeof details.node_type === 'string' ? details.node_type.slice(0, 100) : null,
  };
}

/**
 * @description The text a finished run was given: the first text input of
 * the encoders wired to `positive`, else of any text encoder.
 * @param {object} entry - A history entry (`prompt`: [number, id, graph, …]).
 * @returns {string} The text ('' when unknown).
 */
function promptTextOf(entry) {
  const graph = Array.isArray(entry?.prompt) ? entry.prompt[2] : null;
  if (!isObject(graph)) return '';
  const ids = Object.values(graph).flatMap((node) =>
    isObject(node?.inputs) ? positiveLinks(node).flatMap((link) => encodersOf(graph, link)) : [],
  );
  const candidates = ids.length > 0 ? ids : Object.keys(graph);
  for (const id of candidates) {
    const inputs = graph[id]?.inputs;
    if (!isObject(inputs)) continue;
    const key = TEXT_INPUTS.find((name) => typeof inputs[name] === 'string' && inputs[name].trim());
    if (key) return inputs[key].trim().slice(0, 1000);
  }
  return '';
}

/**
 * @description Explain a refusal of POST /prompt in one line.
 * @param {object} body - The JSON answer ({ error, node_errors }).
 * @returns {string} The reason.
 */
function describePromptError(body) {
  const error = isObject(body?.error) ? body.error : {};
  const nodeErrors = isObject(body?.node_errors) ? body.node_errors : {};
  const first = Object.values(nodeErrors).find((item) => Array.isArray(item?.errors));
  const detail = first?.errors?.[0];
  const parts = [error.message ?? 'Prompt refused'];
  if (detail) {
    parts.push(
      `${first.class_type ?? 'node'}: ${detail.message ?? ''}${detail.details ? ` (${detail.details})` : ''}`,
    );
  }
  return parts.join(' — ').slice(0, 300);
}

export {
  PLACEHOLDERS,
  PREVIEW_NODES,
  PREVIEW_MEGAPIXELS,
  SAMPLERS,
  SCHEDULERS,
  MAX_SEED,
  randomSeed,
  readSeed,
  builtInWorkflow,
  parseWorkflow,
  prepareWorkflow,
  imageSourceOf,
  addPreviewBranch,
  imagesOf,
  outcomeOf,
  promptTextOf,
  describePromptError,
};
