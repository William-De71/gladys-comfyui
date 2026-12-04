// -----------------------------------------------------------------------------
// Entry point of the ComfyUI external integration.
//
// Image generation on a ComfyUI server of the local network (HTTP + WebSocket,
// the routes of ComfyUI's server.py):
//   - device: the ComfyUI server, whose camera shows the last image, with its
//     status, its queue and the duration of the last generation
//     (see src/device.js);
//   - scene actions: generate an image (built-in text-to-image workflow or
//     the user's own exported workflows), stop the generation, free the
//     memory of the graphics card;
//   - scene triggers: an image is ready, a generation fails;
//   - dashboard widgets: the generated image with a "Generate" form, the
//     latest images, the server.
//
// This file only wires the SDK client: the handlers are in src/app.js.
//
// Environment variables provided by the Gladys supervisor:
//   GLADYS_HOST_API_URL / GLADYS_INTEGRATION_TOKEN / GLADYS_INTEGRATION_SELECTOR
//   TZ (the timezone of Gladys: the first guess of the language)
// The SDK reads the first three: `new GladysIntegration()` is enough.
// -----------------------------------------------------------------------------

import { readFileSync } from 'node:fs';
import { GladysIntegration, logger } from '@gladysassistant/integration-sdk';
import { createApp } from './src/app.js';
import { createComfyApi } from './src/comfyui-api.js';

const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));

const gladys = new GladysIntegration();
createApp(gladys, { api: createComfyApi({ userAgent: `gladys-comfyui/${version}` }) });

// --- Startup -----------------------------------------------------------------------
logger.info(`Starting the ComfyUI integration ${version}...`);
gladys.connect().catch((err) => {
  logger.error('Initial connection failed', err);
  process.exit(1);
});
