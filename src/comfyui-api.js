// -----------------------------------------------------------------------------
// The client of a ComfyUI server, on the local network: the routes of
// server.py (documented in the openapi.yaml of the ComfyUI repository). The
// routes without the `/api` prefix exist in every ComfyUI version.
//
//   GET  /system_stats           version, RAM, devices (VRAM)
//   GET  /queue                  running and pending runs
//   GET  /history?max_items=n    the last finished runs
//   GET  /history/{id}           one run
//   GET  /models/checkpoints     checkpoint files
//   GET  /object_info/{class}    the inputs of a node class
//   POST /prompt                 queue a workflow (400: refused, node_errors)
//   GET  /view?…&preview=jpeg;q  an image, converted to JPEG by ComfyUI
//   POST /interrupt · /queue · /free
//   WS   /ws?clientId=…          status (queue size, broadcast), progress and
//                                execution events of the runs queued with
//                                this client id
//
// ComfyUI has no authentication of its own: an optional token is sent as
// `Authorization: Bearer …` for a server behind an authenticating reverse
// proxy. It is never logged.
// -----------------------------------------------------------------------------

const REQUEST_TIMEOUT_MS = 15 * 1000;
const IMAGE_TIMEOUT_MS = 30 * 1000;
const MAX_JSON_BYTES = 20 * 1024 * 1024;

class AuthError extends Error {
  /** @param {number} status - 401 or 403. */
  constructor(status) {
    super(`The ComfyUI server refused the request (HTTP ${status}): check the access token`);
    this.name = 'AuthError';
    this.status = status;
  }
}

class ApiError extends Error {
  /**
   * @param {number} status - HTTP status.
   * @param {string} message - Message.
   * @param {object|null} [body] - The JSON answer.
   */
  constructor(status, message, body = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.body = body;
  }
}

class UnreachableError extends Error {
  /** @param {string} message - Why. */
  constructor(message) {
    super(message);
    this.name = 'UnreachableError';
  }
}

/**
 * @description Normalize a server address typed by the user:
 * "192.168.1.20:8188" → "http://192.168.1.20:8188".
 * @param {string} value - The address.
 * @returns {string|null} The base URL without trailing slash, or null.
 */
function normalizeServerUrl(value) {
  const text = typeof value === 'string' ? value.trim() : '';
  if (!text) return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `http://${text}`;
  let url;
  try {
    url = new URL(withScheme);
  } catch {
    return null;
  }
  if (!['http:', 'https:'].includes(url.protocol) || !url.hostname) return null;
  url.search = '';
  url.hash = '';
  return url.toString().replace(/\/+$/, '');
}

/**
 * @description Create the client.
 * @param {object} [options] - Options.
 * @param {Function} [options.fetch] - fetch (tests).
 * @param {Function} [options.WebSocket] - WebSocket class (tests).
 * @param {string} [options.userAgent] - User-Agent.
 * @returns {object} The client.
 */
function createComfyApi({
  fetch: fetchImpl = globalThis.fetch,
  WebSocket: WebSocketImpl = globalThis.WebSocket,
  userAgent = 'gladys-comfyui',
} = {}) {
  let base = null;
  let token = '';

  const headers = (extra = {}) => ({
    'user-agent': userAgent,
    ...(token ? { authorization: `Bearer ${token}` } : {}),
    ...extra,
  });

  /**
   * @description One request.
   * @param {string} path - Path and query.
   * @param {object} [options] - Options.
   * @param {string} [options.method] - Method.
   * @param {object} [options.body] - JSON body.
   * @param {string} [options.as] - json, buffer or none.
   * @param {number} [options.timeout] - Timeout (ms).
   * @returns {Promise<any>} The answer.
   */
  async function request(
    path,
    { method = 'GET', body, as = 'json', timeout = REQUEST_TIMEOUT_MS } = {},
  ) {
    if (!base) throw new UnreachableError('No ComfyUI server address');
    let response;
    try {
      response = await fetchImpl(`${base}${path}`, {
        method,
        headers: headers(body === undefined ? {} : { 'content-type': 'application/json' }),
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(timeout),
        redirect: 'follow',
      });
    } catch (err) {
      const reason =
        err?.name === 'TimeoutError'
          ? 'timeout'
          : (err?.cause?.code ?? err?.code ?? err?.message ?? 'network');
      throw new UnreachableError(`ComfyUI unreachable (${String(reason).slice(0, 60)})`);
    }
    if (response.status === 401 || response.status === 403) {
      await response.body?.cancel?.().catch(() => {});
      throw new AuthError(response.status);
    }
    if (as === 'buffer' && response.ok) {
      return {
        buffer: Buffer.from(await response.arrayBuffer()),
        contentType: response.headers.get('content-type') ?? '',
      };
    }
    const text = await response.text();
    if (text.length > MAX_JSON_BYTES) throw new ApiError(response.status, 'Answer too large');
    let json = null;
    if (text) {
      try {
        json = JSON.parse(text);
      } catch {
        json = null;
      }
    }
    if (!response.ok) {
      throw new ApiError(response.status, `HTTP ${response.status} on ${path.split('?')[0]}`, json);
    }
    if (as === 'none') return null;
    if (json === null) throw new ApiError(response.status, `Not JSON on ${path.split('?')[0]}`);
    return json;
  }

  return {
    /**
     * @description Set the server and the optional token.
     * @param {string} url - Address typed by the user.
     * @param {string} [accessToken] - Bearer token.
     * @returns {string|null} The normalized base URL.
     */
    setServer(url, accessToken = '') {
      base = normalizeServerUrl(url);
      token = typeof accessToken === 'string' ? accessToken.trim() : '';
      return base;
    },
    hasServer: () => base !== null,
    baseUrl: () => base,

    systemStats: () => request('/system_stats'),
    queue: () => request('/queue'),
    /**
     * @param {number} maxItems - How many.
     * @returns {Promise<object>} The last finished runs, by id (oldest first).
     */
    history: (maxItems) => request(`/history?max_items=${Math.max(1, Math.floor(maxItems))}`),
    /**
     * @param {string} id - Run id.
     * @returns {Promise<object|null>} The run, or null while it is not finished.
     */
    async historyOf(id) {
      const answer = await request(`/history/${encodeURIComponent(id)}`);
      return answer?.[id] ?? null;
    },
    /** @returns {Promise<string[]>} The checkpoint files. */
    async checkpoints() {
      const answer = await request('/models/checkpoints');
      return Array.isArray(answer) ? answer.filter((name) => typeof name === 'string') : [];
    },
    /**
     * @param {string} nodeClass - Node class.
     * @returns {Promise<object|null>} Its required + optional inputs, or null when unknown.
     */
    async nodeInputs(nodeClass) {
      const answer = await request(`/object_info/${encodeURIComponent(nodeClass)}`);
      const info = answer?.[nodeClass];
      if (!info?.input) return null;
      return { ...(info.input.required ?? {}), ...(info.input.optional ?? {}) };
    },
    /**
     * @description Queue a workflow.
     * @param {object} workflow - API format.
     * @param {object} options - Options.
     * @param {string} options.clientId - Our WebSocket client id.
     * @param {string} [options.promptId] - The id to give the run (UUID).
     * @returns {Promise<{promptId: string, number: number}>} The run.
     */
    async queuePrompt(workflow, { clientId, promptId }) {
      const answer = await request('/prompt', {
        method: 'POST',
        body: {
          prompt: workflow,
          client_id: clientId,
          ...(promptId ? { prompt_id: promptId } : {}),
          extra_data: { comfy_usage_source: 'gladys-assistant' },
        },
      });
      if (typeof answer?.prompt_id !== 'string')
        throw new ApiError(200, 'No prompt_id in the answer');
      return { promptId: answer.prompt_id, number: Number(answer.number) };
    },
    /**
     * @description An image as JPEG, at the given quality.
     * @param {{filename: string, subfolder: string, type: string}} image - The image.
     * @param {number} quality - JPEG quality (1-100).
     * @returns {Promise<Buffer>} The JPEG bytes.
     */
    async jpeg(image, quality) {
      const query = new URLSearchParams({
        filename: image.filename,
        subfolder: image.subfolder ?? '',
        type: image.type ?? 'output',
        preview: `jpeg;${Math.round(quality)}`,
        channel: 'rgb',
      });
      const { buffer } = await request(`/view?${query}`, {
        as: 'buffer',
        timeout: IMAGE_TIMEOUT_MS,
      });
      return buffer;
    },
    /**
     * @description The address of an image on the server (for a notification).
     * @param {{filename: string, subfolder: string, type: string}} image - The image.
     * @returns {string} The URL (no token in it).
     */
    viewUrl(image) {
      const query = new URLSearchParams({
        filename: image.filename,
        subfolder: image.subfolder ?? '',
        type: image.type ?? 'output',
      });
      return `${base}/view?${query}`;
    },
    /** @param {string} [promptId] - Only this run (when it is the running one). */
    interrupt: (promptId) =>
      request('/interrupt', {
        method: 'POST',
        body: promptId ? { prompt_id: promptId } : {},
        as: 'none',
      }),
    clearQueue: () => request('/queue', { method: 'POST', body: { clear: true }, as: 'none' }),
    /** @param {string[]} ids - Pending runs to drop. */
    deleteFromQueue: (ids) =>
      request('/queue', { method: 'POST', body: { delete: ids }, as: 'none' }),
    freeMemory: () =>
      request('/free', {
        method: 'POST',
        body: { unload_models: true, free_memory: true },
        as: 'none',
      }),

    /**
     * @description Open the WebSocket of the server.
     * @param {string} clientId - Our client id.
     * @returns {WebSocket} The socket (the caller wires the events).
     */
    openSocket(clientId) {
      if (!base) throw new UnreachableError('No ComfyUI server address');
      const url = new URL(`${base}/ws`);
      url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
      url.searchParams.set('clientId', clientId);
      // The WebSocket of Node (undici) takes headers in its second argument.
      return new WebSocketImpl(url.toString(), { headers: headers() });
    },
  };
}

export { AuthError, ApiError, UnreachableError, normalizeServerUrl, createComfyApi };
