// -----------------------------------------------------------------------------
// Made-up ComfyUI answers, shaped like those of a running ComfyUI 0.47.0
// (/system_stats, /queue, /history entries, WebSocket messages), a fake
// client with the same methods as src/comfyui-api.js, and a fake WebSocket.
// Never a real server.
// -----------------------------------------------------------------------------

import { ApiError, UnreachableError } from '../../src/comfyui-api.js';

const T0 = Date.parse('2026-12-04T18:00:00Z');
// A small valid JPEG header followed by bytes: enough for the code paths.
const jpegOf = (size, fill = 7) => {
  const buffer = Buffer.alloc(size, fill);
  buffer[0] = 0xff;
  buffer[1] = 0xd8;
  buffer[2] = 0xff;
  return buffer;
};

const STATS = {
  system: {
    os: 'linux',
    ram_total: 34359738368,
    ram_free: 21474836480,
    comfyui_version: '0.47.0',
    python_version: '3.12.16',
    pytorch_version: '2.15.0+cu128',
    embedded_python: false,
    argv: ['main.py', '--listen', '0.0.0.0'],
  },
  devices: [
    {
      name: 'cuda:0 NVIDIA GeForce RTX 4070 : cudaMallocAsync',
      type: 'cuda',
      index: 0,
      vram_total: 12878086144,
      vram_free: 8160437862,
      torch_vram_total: 0,
      torch_vram_free: 0,
    },
  ],
};

/**
 * @description A finished run as /history gives it.
 * @param {object} options - Options.
 * @param {string} [options.status] - success, error or interrupted.
 * @param {number} [options.start] - Start (ms).
 * @param {number} [options.seconds] - Duration.
 * @param {string} [options.text] - The text of the CLIPTextEncode.
 * @param {boolean} [options.preview] - With the preview branch of Gladys.
 * @returns {object} The entry.
 */
function historyEntry({
  status = 'success',
  start = T0,
  seconds = 8.4,
  text = 'a red fox',
  preview = true,
} = {}) {
  const end = start + seconds * 1000;
  const graph = {
    4: { class_type: 'CheckpointLoaderSimple', inputs: { ckpt_name: 'sdxl.safetensors' } },
    6: { class_type: 'CLIPTextEncode', inputs: { text, clip: ['4', 1] } },
    7: { class_type: 'CLIPTextEncode', inputs: { text: 'blurry', clip: ['4', 1] } },
    3: {
      class_type: 'KSampler',
      inputs: { seed: 1, positive: ['6', 0], negative: ['7', 0], model: ['4', 0] },
    },
    9: { class_type: 'SaveImage', inputs: { images: ['8', 0], filename_prefix: 'Gladys' } },
  };
  const messages = [['execution_start', { prompt_id: 'x', timestamp: start }]];
  const outputs = {};
  if (status === 'success') {
    messages.push(['execution_success', { prompt_id: 'x', timestamp: end }]);
    outputs[9] = { images: [{ filename: 'Gladys_00001_.png', subfolder: '', type: 'output' }] };
    if (preview) {
      outputs.gladys_preview = {
        images: [{ filename: 'ComfyUI_temp_abcde_00001_.png', subfolder: '', type: 'temp' }],
      };
    }
  } else if (status === 'interrupted') {
    messages.push([
      'execution_interrupted',
      { prompt_id: 'x', node_id: '3', node_type: 'KSampler', timestamp: end },
    ]);
  } else {
    messages.push([
      'execution_error',
      {
        prompt_id: 'x',
        node_id: '3',
        node_type: 'KSampler',
        exception_message: 'CUDA out of memory',
        exception_type: 'torch.OutOfMemoryError',
        timestamp: end,
      },
    ]);
  }
  return {
    prompt: [0, 'x', graph, {}, ['9']],
    outputs,
    status: {
      status_str: status === 'success' ? 'success' : 'error',
      completed: status === 'success',
      messages,
    },
    meta: {},
  };
}

/**
 * @description A fake ComfyUI client: what the tests set is what it answers.
 * @returns {object} The client, with `calls`, `entries`, `queueState`,
 *   `prompts` and `fail` to drive it.
 */
function fakeApi() {
  let base = null;
  const api = {
    calls: [],
    stats: structuredClone(STATS),
    entries: {},
    queueState: { queue_running: [], queue_pending: [] },
    checkpointList: ['sd_xl_base_1.0.safetensors', 'v1-5-pruned.safetensors'],
    scaleInputs: {
      image: ['IMAGE', {}],
      upscale_method: ['COMBO', {}],
      megapixels: ['FLOAT', {}],
      resolution_steps: ['INT', {}],
    },
    prompts: [],
    jpegSize: 40000,
    // method name -> Error thrown by it
    fail: {},
    // what POST /prompt answers: the id asked for (default) or a fixed one
    answerId: null,
    sockets: [],
    socketHeaders: null,
  };
  const call = (name, ...args) => {
    api.calls.push(args.length ? `${name}:${args.join(',')}` : name);
    if (api.fail[name]) throw api.fail[name];
  };
  Object.assign(api, {
    setServer(url) {
      base = url ? `http://${String(url).replace(/^https?:\/\//, '')}` : null;
      return base;
    },
    hasServer: () => base !== null,
    baseUrl: () => base,
    async systemStats() {
      call('systemStats');
      return api.stats;
    },
    async queue() {
      call('queue');
      return api.queueState;
    },
    async history(max) {
      call('history', max);
      return structuredClone(api.entries);
    },
    async checkpoints() {
      call('checkpoints');
      return api.checkpointList;
    },
    async nodeInputs(name) {
      call('nodeInputs', name);
      return api.scaleInputs;
    },
    async queuePrompt(workflow, { clientId, promptId }) {
      call('queuePrompt');
      api.prompts.push({ workflow, clientId, promptId });
      return { promptId: api.answerId ?? promptId, number: api.prompts.length };
    },
    async jpeg(image, quality) {
      call('jpeg', image.filename, quality);
      const size = typeof api.jpegSize === 'function' ? api.jpegSize(quality) : api.jpegSize;
      return jpegOf(size, quality);
    },
    viewUrl: (image) =>
      `${base}/view?filename=${image.filename}&subfolder=${image.subfolder}&type=${image.type}`,
    async interrupt() {
      call('interrupt');
    },
    async clearQueue() {
      call('clearQueue');
    },
    async freeMemory() {
      call('freeMemory');
    },
    openSocket(clientId) {
      call('openSocket');
      if (api.fail.openSocket) throw api.fail.openSocket;
      const socket = new FakeSocket(clientId);
      api.sockets.push(socket);
      return socket;
    },
    /** @returns {FakeSocket} The last socket opened. */
    socket: () => api.sockets.at(-1),
  });
  return api;
}

/** A fake WebSocket: the test opens, sends messages, closes. */
class FakeSocket {
  /** @param {string} clientId - Client id. */
  constructor(clientId) {
    this.clientId = clientId;
    this.listeners = new Map();
    this.closed = false;
  }

  /**
   * @param {string} type - Event.
   * @param {Function} listener - Listener.
   */
  addEventListener(type, listener) {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
  }

  /**
   * @param {string} type - Event.
   * @param {object} [event] - Payload.
   */
  emit(type, event = {}) {
    (this.listeners.get(type) ?? []).forEach((listener) => listener(event));
  }

  open() {
    this.emit('open');
  }

  /** @param {object} message - `{ type, data }`. */
  message(message) {
    this.emit('message', { data: JSON.stringify(message) });
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    this.emit('close');
  }
}

const unreachable = () => new UnreachableError('ComfyUI unreachable (ECONNREFUSED)');
const badPrompt = () =>
  new ApiError(400, 'HTTP 400 on /prompt', {
    error: {
      type: 'prompt_outputs_failed_validation',
      message: 'Prompt outputs failed validation',
    },
    node_errors: {
      4: {
        errors: [
          {
            type: 'value_not_in_list',
            message: 'Value not in list',
            details: "ckpt_name: 'missing.safetensors' not in ['sdxl.safetensors']",
          },
        ],
        class_type: 'CheckpointLoaderSimple',
      },
    },
  });

/** A user workflow in the API format, as "Export (API)" saves it (Flux-like). */
const FLUX_WORKFLOW = {
  6: { class_type: 'CLIPTextEncode', inputs: { text: 'a portrait', clip: ['11', 0] } },
  8: { class_type: 'VAEDecode', inputs: { samples: ['13', 0], vae: ['10', 0] } },
  9: { class_type: 'SaveImage', inputs: { images: ['8', 0], filename_prefix: 'flux' } },
  10: { class_type: 'VAELoader', inputs: { vae_name: 'ae.safetensors' } },
  11: {
    class_type: 'DualCLIPLoader',
    inputs: { clip_name1: 't5xxl.safetensors', clip_name2: 'clip_l.safetensors', type: 'flux' },
  },
  12: {
    class_type: 'UNETLoader',
    inputs: { unet_name: 'flux1-dev.safetensors', weight_dtype: 'default' },
  },
  13: {
    class_type: 'SamplerCustomAdvanced',
    inputs: {
      noise: ['25', 0],
      guider: ['22', 0],
      sampler: ['16', 0],
      sigmas: ['17', 0],
      latent_image: ['27', 0],
    },
  },
  16: { class_type: 'KSamplerSelect', inputs: { sampler_name: 'euler' } },
  17: {
    class_type: 'BasicScheduler',
    inputs: { scheduler: 'simple', steps: 20, denoise: 1, model: ['12', 0] },
  },
  22: { class_type: 'BasicGuider', inputs: { model: ['12', 0], conditioning: ['26', 0] } },
  25: { class_type: 'RandomNoise', inputs: { noise_seed: 42 } },
  26: { class_type: 'FluxGuidance', inputs: { guidance: 3.5, conditioning: ['6', 0] } },
  27: { class_type: 'EmptySD3LatentImage', inputs: { width: 1024, height: 1024, batch_size: 1 } },
};

export {
  T0,
  STATS,
  FLUX_WORKFLOW,
  jpegOf,
  historyEntry,
  fakeApi,
  FakeSocket,
  unreachable,
  badPrompt,
};
