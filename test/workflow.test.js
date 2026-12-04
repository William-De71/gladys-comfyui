// Workflows: built-in graph, pasted workflows, text and seed, preview branch,
// reading the history entries.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  builtInWorkflow,
  parseWorkflow,
  prepareWorkflow,
  addPreviewBranch,
  imageSourceOf,
  imagesOf,
  outcomeOf,
  promptTextOf,
  describePromptError,
  readSeed,
  randomSeed,
  PREVIEW_NODES,
  MAX_SEED,
} from '../src/workflow.js';
import { FLUX_WORKFLOW, historyEntry, badPrompt, T0 } from './helpers/fixtures.js';

const SCALE = { image: [], upscale_method: [], megapixels: [], resolution_steps: [] };

test('the built-in workflow is the classic text-to-image graph', () => {
  const graph = builtInWorkflow({
    checkpoint: 'sdxl.safetensors',
    prompt: 'a red fox',
    negative: 'blurry',
    seed: 12,
    width: 832,
    height: 1216,
    steps: 30,
    cfg: 6.5,
    sampler: 'dpmpp_2m',
    scheduler: 'karras',
  });
  assert.deepEqual(
    Object.values(graph)
      .map((node) => node.class_type)
      .sort(),
    [
      'CLIPTextEncode',
      'CLIPTextEncode',
      'CheckpointLoaderSimple',
      'EmptyLatentImage',
      'KSampler',
      'SaveImage',
      'VAEDecode',
    ],
  );
  assert.equal(graph[6].inputs.text, 'a red fox');
  assert.equal(graph[7].inputs.text, 'blurry');
  assert.deepEqual(graph[3].inputs.positive, ['6', 0]);
  assert.equal(graph[3].inputs.seed, 12);
  assert.equal(graph[3].inputs.sampler_name, 'dpmpp_2m');
  assert.deepEqual([graph[5].inputs.width, graph[5].inputs.height], [832, 1216]);
  assert.equal(graph[4].inputs.ckpt_name, 'sdxl.safetensors');
});

test('a pasted workflow: API format only, with a clear reason otherwise', () => {
  assert.deepEqual(parseWorkflow(''), { ok: false, error: 'empty' });
  assert.deepEqual(parseWorkflow('  '), { ok: false, error: 'empty' });
  assert.deepEqual(parseWorkflow('{"3": '), { ok: false, error: 'json' });
  assert.deepEqual(parseWorkflow('[1, 2]'), { ok: false, error: 'not_api' });
  assert.deepEqual(parseWorkflow('{"a": 1}'), { ok: false, error: 'not_api' });
  assert.deepEqual(parseWorkflow('{}'), { ok: false, error: 'not_api' });
  const ui = { last_node_id: 9, nodes: [{ id: 3, type: 'KSampler' }], links: [] };
  assert.deepEqual(parseWorkflow(JSON.stringify(ui)), { ok: false, error: 'ui_format' });
  const ok = parseWorkflow(JSON.stringify(FLUX_WORKFLOW));
  assert.equal(ok.ok, true);
  assert.equal(Object.keys(ok.workflow).length, 13);
  const wrapped = parseWorkflow(JSON.stringify({ prompt: FLUX_WORKFLOW }));
  assert.equal(wrapped.ok, true, 'a { prompt: {...} } wrapper');
  assert.equal(wrapped.workflow[6].class_type, 'CLIPTextEncode');
});

test('placeholders first: {{prompt}} and {{negative_prompt}} anywhere', () => {
  const graph = {
    1: {
      class_type: 'CLIPTextEncode',
      inputs: { text: 'masterpiece, {{prompt}}, 8k', clip: ['4', 1] },
    },
    2: { class_type: 'CLIPTextEncode', inputs: { text: '{{negative_prompt}}', clip: ['4', 1] } },
    3: { class_type: 'KSampler', inputs: { seed: 5, positive: ['2', 0], negative: ['1', 0] } },
    4: {
      class_type: 'SaveImage',
      inputs: { images: ['9', 0], filename_prefix: 'gladys-{{prompt}}' },
    },
  };
  const result = prepareWorkflow(graph, { prompt: 'a cat', negative: 'dogs', seed: 99 });
  assert.equal(result.workflow[1].inputs.text, 'masterpiece, a cat, 8k');
  assert.equal(result.workflow[2].inputs.text, 'dogs');
  assert.equal(result.workflow[4].inputs.filename_prefix, 'gladys-a cat');
  assert.deepEqual([result.prompts, result.negatives, result.seeds], [2, 1, 1]);
  assert.equal(result.workflow[3].inputs.seed, 99);
  assert.equal(
    graph[1].inputs.text,
    'masterpiece, {{prompt}}, 8k',
    'the original is never changed',
  );
});

test('no placeholder: the text encoders of the samplers, through Flux guidance', () => {
  const sd = builtInWorkflow({ checkpoint: 'x', prompt: 'old', negative: 'old negative', seed: 1 });
  const result = prepareWorkflow(sd, { prompt: 'new', negative: 'ugly', seed: 3 });
  assert.equal(result.workflow[6].inputs.text, 'new');
  assert.equal(result.workflow[7].inputs.text, 'ugly');
  const keep = prepareWorkflow(sd, { prompt: 'new', negative: '', seed: 3 });
  assert.equal(
    keep.workflow[7].inputs.text,
    'old negative',
    'an empty negative keeps the workflow one',
  );

  const flux = prepareWorkflow(FLUX_WORKFLOW, { prompt: 'a lighthouse', seed: 77 });
  assert.equal(
    flux.workflow[6].inputs.text,
    'a lighthouse',
    'BasicGuider → FluxGuidance → CLIPTextEncode',
  );
  assert.equal(flux.workflow[25].inputs.noise_seed, 77);
  assert.deepEqual([flux.prompts, flux.seeds], [1, 1]);
});

test('SDXL encoders get every text input; a seed wired to a node stays a link', () => {
  const graph = {
    1: {
      class_type: 'CLIPTextEncodeSDXL',
      inputs: { text_g: 'a', text_l: 'b', width: 1024, clip: ['5', 1] },
    },
    2: { class_type: 'PrimitiveInt', inputs: { value: 5 } },
    3: {
      class_type: 'KSamplerAdvanced',
      inputs: { noise_seed: ['2', 0], positive: ['1', 0], negative: ['1', 0] },
    },
  };
  const result = prepareWorkflow(graph, { prompt: 'a tree', seed: 1 });
  // The same encoder on both sides is never overwritten.
  assert.equal(result.prompts, 0);
  graph[3].inputs.negative = ['4', 0];
  graph[4] = { class_type: 'CLIPTextEncode', inputs: { text: 'neg' } };
  const again = prepareWorkflow(graph, { prompt: 'a tree', seed: 1 });
  assert.deepEqual(
    [again.workflow[1].inputs.text_g, again.workflow[1].inputs.text_l],
    ['a tree', 'a tree'],
  );
  assert.deepEqual(again.workflow[3].inputs.noise_seed, ['2', 0]);
  assert.equal(again.seeds, 0);
});

test('nowhere to write the text: 0 prompts (the action refuses it)', () => {
  const graph = {
    1: { class_type: 'EmptyImage', inputs: { width: 64, height: 64, batch_size: 1, color: 0 } },
    2: { class_type: 'SaveImage', inputs: { images: ['1', 0], filename_prefix: 'x' } },
  };
  assert.equal(prepareWorkflow(graph, { prompt: 'x', seed: 1 }).prompts, 0);
});

test('the preview branch: scaled to 0.25 megapixel, after the first SaveImage', () => {
  const graph = builtInWorkflow({ checkpoint: 'x', prompt: 'p', seed: 1 });
  assert.deepEqual(imageSourceOf(graph), ['8', 0]);
  const { workflow, preview } = addPreviewBranch(structuredClone(graph), SCALE);
  assert.equal(preview, true);
  assert.deepEqual(workflow[PREVIEW_NODES.scale], {
    class_type: 'ImageScaleToTotalPixels',
    inputs: { image: ['8', 0], upscale_method: 'area', megapixels: 0.25, resolution_steps: 1 },
  });
  assert.deepEqual(workflow[PREVIEW_NODES.save], {
    class_type: 'PreviewImage',
    inputs: { images: [PREVIEW_NODES.scale, 0] },
  });
  // An older ComfyUI without resolution_steps: only the inputs it declares.
  const old = addPreviewBranch(structuredClone(graph), {
    image: [],
    upscale_method: [],
    megapixels: [],
  }).workflow;
  assert.equal('resolution_steps' in old[PREVIEW_NODES.scale].inputs, false);
  // Without the node: the full image goes to the preview.
  const none = addPreviewBranch(structuredClone(graph), null).workflow;
  assert.equal(none[PREVIEW_NODES.scale], undefined);
  assert.deepEqual(none[PREVIEW_NODES.save].inputs.images, ['8', 0]);
  // No image output (a video workflow): unchanged.
  const video = { 1: { class_type: 'SaveAnimatedWEBP', inputs: { images: ['2', 0] } } };
  assert.deepEqual(addPreviewBranch(structuredClone(video), SCALE), {
    workflow: video,
    preview: false,
  });
});

test('the images of a finished run: the preview to show, the output saved', () => {
  const entry = historyEntry();
  assert.deepEqual(imagesOf(entry), {
    preview: { filename: 'ComfyUI_temp_abcde_00001_.png', subfolder: '', type: 'temp' },
    output: { filename: 'Gladys_00001_.png', subfolder: '', type: 'output' },
  });
  const foreign = historyEntry({ preview: false });
  assert.deepEqual(imagesOf(foreign).preview, imagesOf(foreign).output);
  const video = { outputs: { 5: { images: [{ filename: 'clip.webp.mp4', type: 'output' }] } } };
  assert.deepEqual(imagesOf(video), { preview: null, output: null });
  assert.deepEqual(imagesOf({}), { preview: null, output: null });
});

test('the outcome of a run: success, error with its node, interrupted, duration', () => {
  assert.deepEqual(outcomeOf(historyEntry({ seconds: 8.44 })), {
    status: 'success',
    startedAt: T0,
    endedAt: T0 + 8440,
    duration: 8.4,
    error: null,
    nodeType: null,
  });
  const failed = outcomeOf(historyEntry({ status: 'error' }));
  assert.equal(failed.status, 'error');
  assert.equal(failed.error, 'CUDA out of memory');
  assert.equal(failed.nodeType, 'KSampler');
  const stopped = outcomeOf(historyEntry({ status: 'interrupted' }));
  assert.equal(stopped.status, 'interrupted');
  assert.equal(stopped.error, 'interrupted');
  assert.equal(outcomeOf({}).status, 'running');
  assert.equal(outcomeOf({ status: { completed: true, messages: [] } }).duration, null);
});

test('the text of a run made elsewhere', () => {
  assert.equal(promptTextOf(historyEntry({ text: '  a blue house  ' })), 'a blue house');
  assert.equal(promptTextOf({ prompt: [0, 'x', FLUX_WORKFLOW] }), 'a portrait');
  assert.equal(promptTextOf({}), '');
  assert.equal(
    promptTextOf({ prompt: [0, 'x', { 1: { class_type: 'EmptyImage', inputs: {} } }] }),
    '',
  );
});

test('a refused prompt is explained in one line', () => {
  assert.equal(
    describePromptError(badPrompt().body),
    "Prompt outputs failed validation — CheckpointLoaderSimple: Value not in list (ckpt_name: 'missing.safetensors' not in ['sdxl.safetensors'])",
  );
  assert.equal(describePromptError({}), 'Prompt refused');
});

test('seeds: a whole number from 0, else random', () => {
  assert.equal(readSeed(''), null);
  assert.equal(readSeed(undefined), null);
  assert.equal(readSeed(-1), null);
  assert.equal(readSeed('abc'), null);
  assert.equal(readSeed(42.7), 42);
  assert.equal(readSeed('7'), 7);
  assert.equal(readSeed(2 ** 60), MAX_SEED);
  assert.equal(
    randomSeed(() => 0.5),
    2 ** 47,
  );
  assert.ok(Number.isSafeInteger(randomSeed()));
});
