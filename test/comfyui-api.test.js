// The HTTP client against a fake fetch: addresses, routes, token, errors.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createComfyApi,
  normalizeServerUrl,
  AuthError,
  ApiError,
  UnreachableError,
} from '../src/comfyui-api.js';

/**
 * @description A fake fetch answering from a table.
 * @param {Function} answer - `(url, init) => Response`.
 * @returns {Function} fetch, with `.calls`.
 */
function fakeFetch(answer) {
  const calls = [];
  const fetch = async (url, init) => {
    calls.push({ url, ...init, body: init.body ? JSON.parse(init.body) : undefined });
    return answer(url, init);
  };
  fetch.calls = calls;
  return fetch;
}
const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

test('the address typed by the user', () => {
  assert.equal(normalizeServerUrl('192.168.1.20:8188'), 'http://192.168.1.20:8188');
  assert.equal(normalizeServerUrl(' http://comfy.local:8188/ '), 'http://comfy.local:8188');
  assert.equal(
    normalizeServerUrl('https://comfy.example.org/comfy/'),
    'https://comfy.example.org/comfy',
  );
  assert.equal(normalizeServerUrl('http://h:8188/?x=1#y'), 'http://h:8188');
  assert.equal(normalizeServerUrl('ftp://h'), null);
  assert.equal(normalizeServerUrl(''), null);
  assert.equal(normalizeServerUrl('http://'), null);
});

test('routes, the Bearer token only when set, the user agent', async () => {
  const fetch = fakeFetch((url) => {
    if (url.includes('/models/checkpoints')) return json(['a.safetensors', 3]);
    if (url.includes('/object_info/'))
      return json({
        ImageScaleToTotalPixels: {
          input: { required: { image: [] }, optional: { megapixels: [] } },
        },
      });
    if (url.includes('/history/')) return json({});
    if (url.endsWith('/prompt')) return json({ prompt_id: 'p-1', number: 4, node_errors: {} });
    return json({ ok: true });
  });
  const api = createComfyApi({ fetch, userAgent: 'gladys-comfyui/0.1.0' });
  assert.equal(api.hasServer(), false);
  await assert.rejects(api.queue(), UnreachableError);
  api.setServer('10.0.0.5:8188');
  await api.systemStats();
  await api.queue();
  await api.history(20.7);
  assert.deepEqual(await api.checkpoints(), ['a.safetensors']);
  assert.deepEqual(await api.nodeInputs('ImageScaleToTotalPixels'), { image: [], megapixels: [] });
  assert.equal(await api.historyOf('p-1'), null, 'not finished yet');
  assert.deepEqual(await api.queuePrompt({ 1: {} }, { clientId: 'gladys-x', promptId: 'p-1' }), {
    promptId: 'p-1',
    number: 4,
  });
  await api.interrupt();
  await api.interrupt('p-1');
  await api.clearQueue();
  await api.deleteFromQueue(['p-2']);
  await api.freeMemory();
  assert.deepEqual(
    fetch.calls.map((call) => `${call.method} ${call.url.replace('http://10.0.0.5:8188', '')}`),
    [
      'GET /system_stats',
      'GET /queue',
      'GET /history?max_items=20',
      'GET /models/checkpoints',
      'GET /object_info/ImageScaleToTotalPixels',
      'GET /history/p-1',
      'POST /prompt',
      'POST /interrupt',
      'POST /interrupt',
      'POST /queue',
      'POST /queue',
      'POST /free',
    ],
  );
  const prompt = fetch.calls[6];
  assert.deepEqual(prompt.body, {
    prompt: { 1: {} },
    client_id: 'gladys-x',
    prompt_id: 'p-1',
    extra_data: { comfy_usage_source: 'gladys-assistant' },
  });
  assert.deepEqual(fetch.calls[8].body, { prompt_id: 'p-1' });
  assert.deepEqual(fetch.calls[9].body, { clear: true });
  assert.deepEqual(fetch.calls[11].body, { unload_models: true, free_memory: true });
  assert.equal(fetch.calls[0].headers['user-agent'], 'gladys-comfyui/0.1.0');
  assert.equal(fetch.calls[0].headers.authorization, undefined);
  api.setServer('10.0.0.5:8188', ' s3cret ');
  await api.queue();
  assert.equal(fetch.calls.at(-1).headers.authorization, 'Bearer s3cret');
});

test('an image as JPEG through the preview of /view; its address without token', async () => {
  const fetch = fakeFetch(
    () =>
      new Response(Buffer.from([0xff, 0xd8, 0xff, 1]), {
        headers: { 'content-type': 'image/jpeg' },
      }),
  );
  const api = createComfyApi({ fetch });
  api.setServer('http://h:8188', 'tok');
  const image = { filename: 'a b.png', subfolder: 'x', type: 'temp' };
  const jpeg = await api.jpeg(image, 55);
  assert.deepEqual([...jpeg], [0xff, 0xd8, 0xff, 1]);
  const url = new URL(fetch.calls[0].url);
  assert.equal(url.pathname, '/view');
  assert.deepEqual(Object.fromEntries(url.searchParams), {
    filename: 'a b.png',
    subfolder: 'x',
    type: 'temp',
    preview: 'jpeg;55',
    channel: 'rgb',
  });
  assert.equal(
    api.viewUrl({ filename: 'Gladys_00001_.png', subfolder: '', type: 'output' }),
    'http://h:8188/view?filename=Gladys_00001_.png&subfolder=&type=output',
  );
});

test('errors: refused token, refused prompt with its body, unreachable, not JSON', async () => {
  let next = () => json({}, 401);
  const api = createComfyApi({ fetch: fakeFetch((...args) => next(...args)) });
  api.setServer('h:8188', 'bad');
  await assert.rejects(
    api.queue(),
    (err) => err instanceof AuthError && err.status === 401 && !err.message.includes('bad'),
  );
  next = () =>
    json({ error: { message: 'Prompt outputs failed validation' }, node_errors: {} }, 400);
  await assert.rejects(
    api.queuePrompt({}, { clientId: 'c' }),
    (err) =>
      err instanceof ApiError &&
      err.status === 400 &&
      err.body.error.message === 'Prompt outputs failed validation',
  );
  next = () => {
    throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNREFUSED' } });
  };
  await assert.rejects(api.queue(), /ComfyUI unreachable \(ECONNREFUSED\)/);
  next = () => {
    throw Object.assign(new Error('timeout'), { name: 'TimeoutError' });
  };
  await assert.rejects(api.queue(), /unreachable \(timeout\)/);
  next = () => new Response('<html>', { status: 200 });
  await assert.rejects(api.queue(), /Not JSON/);
  next = () => json({ number: 1 });
  await assert.rejects(api.queuePrompt({}, { clientId: 'c' }), /No prompt_id/);
});

test('the socket: ws:// or wss://, our client id, the token header', () => {
  const opened = [];
  class FakeWebSocket {
    constructor(url, options) {
      opened.push({ url, options });
    }
  }
  const api = createComfyApi({ fetch: async () => json({}), WebSocket: FakeWebSocket });
  assert.throws(() => api.openSocket('c'), UnreachableError);
  api.setServer('h:8188', 'tok');
  api.openSocket('gladys-1');
  api.setServer('https://comfy.example.org/base');
  api.openSocket('gladys-2');
  assert.equal(opened[0].url, 'ws://h:8188/ws?clientId=gladys-1');
  assert.equal(opened[0].options.headers.authorization, 'Bearer tok');
  assert.equal(opened[1].url, 'wss://comfy.example.org/base/ws?clientId=gladys-2');
  assert.equal(opened[1].options.headers.authorization, undefined);
});
