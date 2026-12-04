# Gladys ComfyUI

**English** · [Français](README.fr.md) · [Deutsch](README.de.md) · [Español](README.es.md)

[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-blue.svg)](LICENSE)
[![Latest release](https://img.shields.io/github/v/release/William-De71/gladys-comfyui?sort=semver)](https://github.com/William-De71/gladys-comfyui/releases)
[![CI](https://img.shields.io/github/actions/workflow/status/William-De71/gladys-comfyui/release.yml?branch=main&label=CI)](https://github.com/William-De71/gladys-comfyui/actions/workflows/release.yml)
[![Gladys](https://img.shields.io/badge/Gladys-%E2%89%A5%205.3.0-2f6fb5)](https://gladysassistant.com)

![ComfyUI for Gladys Assistant](cover.jpg)

[Gladys Assistant](https://gladysassistant.com) external integration for **ComfyUI**, the open-source image generation tool you run on your own computer: Gladys asks it for images from scenes and from the dashboard, and shows them as a camera. Everything stays on your network: no cloud, no account, no API key.

User documentation: [English](docs/en.md) · [Français](docs/fr.md) · [Deutsch](docs/de.md) · [Español](docs/es.md).

Not affiliated with Comfy Org. Tested against a running ComfyUI 0.47.0 (on the processor, with a workflow that needs no model); not yet with a graphics card and a real checkpoint.

## Features

- **Generate an image** from a scene or from a dashboard form: a built-in text-to-image workflow for Stable Diffusion 1.5 and SDXL checkpoints, or up to **three of your own workflows** (Flux, LoRA, upscale…) exported with "Export (API)".
- Your text goes where the workflow says `{{prompt}}` (and `{{negative_prompt}}`), or else in the text encoders wired to the sampler; every sampler gets the seed of the run (random, or the one you give).
- **One device**: the last image as a camera image (ready for "Send a camera image"), the status, the queue and the duration of the last generation.
- **2 scene triggers**, **3 scene actions** and **3 dashboard widgets** (below), a **Test the connection** button that lists the checkpoints and checks your workflows.
- Live: the ComfyUI WebSocket says when an image is ready and how far the generation is; reconnection with a backoff when the computer sleeps.
- Four languages everywhere: English, French, German, Spanish.

## How it works

![Architecture: the integration container talks to Gladys and, on the local network, to the ComfyUI server of your computer (illustration)](docs/assets/architecture.svg)

```mermaid
flowchart LR
  G[(Gladys)] -- "REST /api/integration/v1/* + WebSocket" --> I[gladys-comfyui container]
  I -- "device, camera image, scene events, widgets" --> G
  I -- "POST /prompt, GET /history, /queue, /view?preview=jpeg" --> C[ComfyUI server :8188]
  C -- "WebSocket /ws: status, progress, execution" --> I
  S[(/data: state.json, images/)] -- "runs already handled, last 12 images" --> I
```

From a scene to an image:

```mermaid
sequenceDiagram
  participant U as User
  participant G as Gladys
  participant I as Integration
  participant C as ComfyUI
  U->>G: Discover, add "ComfyUI"
  G->>I: scene action generate_image ("our house under the snow")
  I->>C: POST /prompt (workflow + text + seed + preview branch)
  C-->>I: WebSocket: execution_start, progress 10/25…
  C-->>I: WebSocket: status, queue empty
  I->>C: GET /history, GET /view?preview=jpeg
  I->>G: camera image of the ComfyUI device
  I-->>G: action outputs: done, seed, duration, image address
  G->>G: the scene sends the camera image on Telegram
```

### Transport

`transports: ["local"]`: the integration only talks to the ComfyUI server whose address you give, over HTTP and WebSocket on your network. Your texts and images never leave your home. `/data` keeps the runs already handled (so a restart never fires a trigger twice), the last 12 runs and their small JPEG.

## Devices and features

| Feature              | Category / type              | Unit | Notes                                     |
| -------------------- | ---------------------------- | ---- | ----------------------------------------- |
| Last image           | `camera` / `image`           | —    | JPEG ≤ 110 KB, from a 0.25 MP preview     |
| Status               | `text` / `text`              | —    | Idle, Generating, Offline, Access refused |
| Queue                | `counter-sensor` / `integer` | —    | runs running and waiting                  |
| Last generation time | `duration` / `decimal`       | s    | of the last finished run                  |

One device per integration (the server of the configuration). Every feature is read-only.

## Scene triggers, actions and widgets

![Generated illustration of the three widgets: the generated image with its "Generate" and "Variation" buttons, the latest images, and the ComfyUI server — not a screenshot](docs/assets/widgets.en.png)

Widgets:

- **Generated image**: the last image, its text, the state (with the percentage of the generation in progress), **Generate** (a form: text, workflow, seed) and **Variation** (same text, new seed).
- **Latest images**: the last 12 images as a grid, a badge (duration, failed, stopped), the details on tap (text, workflow, seed, duration, error, file).
- **ComfyUI server**: queue, free VRAM and RAM, last duration, version and graphics card, **Stop**, **Clear the queue**, **Free the memory**.

Scene triggers: **An image is ready**, **A generation fails** — for the images asked from the dashboard or made in ComfyUI itself (filters: who asked, workflow). An image a scene asked for never fires them: the scene already has the result in the outputs of its action, and a scene bound to "an image is ready" that generates an image would loop.

Scene actions: **Generate an image** (text, negative prompt, workflow, seed, wait up to 105 s; outputs: status, run id, seed, duration, address of the full image), **Stop the generation** (and clear the queue), **Free the memory of ComfyUI** (unload the models).

Examples:

- Every morning at 7 → generate "our house under {{the weather}}, watercolour", then show it on the dashboard.
- When the doorbell rings at Christmas → generate a Christmas card and send the camera image on Telegram.
- When the game PC starts → free the memory of ComfyUI.

## Requirements

- Gladys Assistant **5.3.0** or later (older instances cannot install it).
- A ComfyUI server reachable from Gladys: started with `--listen` (for example `python main.py --listen 0.0.0.0`), port 8188 by default.
- For the built-in workflow: a Stable Diffusion 1.5 or SDXL checkpoint in `models/checkpoints`. For anything else: your own workflow.

## Installation

- **From the store**: Integrations → ComfyUI → Install.
- **From the repository URL**: Integrations → external integration → `https://github.com/William-De71/gladys-comfyui`.
- **Developer mode**: run `npm start` with the variables given by Gladys (see Development).

## Configuration

| Field or button                 | Default   | Meaning                                               |
| ------------------------------- | --------- | ----------------------------------------------------- |
| Address of the ComfyUI server   | —         | Required, `http://192.168.1.20:8188`                  |
| Access token (optional)         | —         | Bearer token of a reverse proxy, a secret             |
| Checkpoint                      | first one | Built-in workflow: file in `models/checkpoints`       |
| Width, height                   | 1024      | Built-in workflow, 64 to 2048 px                      |
| Steps, CFG scale                | 25, 7     | Built-in workflow                                     |
| Sampler, scheduler              | euler     | Built-in workflow                                     |
| Negative prompt                 | blurry…   | Unless a scene says otherwise                         |
| Workflow 1 to 3, and their name | —         | The JSON of "Export (API)"                            |
| Follow every image of ComfyUI   | yes       | Also show the images made from ComfyUI, fire triggers |
| Language of the device texts    | automatic | Feature names and status                              |
| Test the connection             | —         | Version, checkpoints, state of your workflows         |

## Usage

1. Enter the address of the server, then press **Test the connection** (Integrations → ComfyUI → Configuration).
2. **Discover**, then add the **ComfyUI** device.
3. Add the **Generated image**, **Latest images** and **ComfyUI server** widgets to a dashboard.
4. Build scenes with the actions and the triggers; "Send a camera image" sends the last image of the ComfyUI device.

## Development

```bash
npm install
npm test                       # node --test, never touches the network
npm run lint                   # ESLint
npm run format:check           # Prettier
npx github:GladysAssistant/integration-store . --skip-image-check
scripts/build-cover.sh         # cover.jpg from docs/assets/cover.svg
docs/illustrations/render.sh   # docs/assets/widgets.<lang>.png
```

Locally, the SDK reads `GLADYS_HOST_API_URL`, `GLADYS_INTEGRATION_TOKEN` and `GLADYS_INTEGRATION_SELECTOR` (given by Gladys in developer mode), and the integration reads `TZ` (first guess of the language). `DEBUG=gladys-integration-sdk` shows the SDK logs. A ComfyUI for tests runs on the processor: `python main.py --cpu --listen`; a workflow `EmptyImage → SaveImage` with `{{prompt}}` in the file name prefix needs no model.

The tests cover the client (routes, token, `/view` preview, errors), the workflows (built-in graph, pasted workflows and their errors, placeholders, text encoders through Flux guidance, seeds, preview branch, history entries), the device (fields Discovery requires, category / type pairs), the scene events, the widgets (`validateWidgetContent`, `validateWidgetImage`), the manifest, the four languages, the release script, and the whole integration against the fake Gladys of the SDK, a fake client and a fake WebSocket (generation from scenes and widgets, triggers, no loop, JPEG quality, offline, refused token, reconnection, restart). `test/structure.test.js` freezes every key users store.

## Release process

![Release pipeline (illustration)](docs/assets/release-pipeline.svg)

Every merge on `main` runs the CI, then computes the version from the [Conventional Commits](https://www.conventionalcommits.org/) since the last tag: `feat` → minor, `fix` / `perf` → patch, `!` or `BREAKING CHANGE` → major (a minor below 1.0.0); `docs`, `chore`, `ci`, `test`, `style`, `refactor`, `build` alone publish nothing. The changelog section is generated, the tag pushed, the multi-architecture image built, then `main` receives the release commit, the GitHub Release is created and a last job checks the public image, the store validator and the topic.

- The pull request title becomes the squash commit, then the changelog line: write it in English, for the user (`pr-title.yml` checks it). Never edit `CHANGELOG.md` by hand.
- 1.0.0 is a decision: Actions → Release → Run workflow with `release-as: 1.0.0`. `dry-run` shows the version and the notes without publishing.
- **Protected branch**: rulesets require a pull request on `main` and lock the `v*` tags; only the maintainer and deploy keys get through. The release pushes with the deploy key of the `release` environment (secret `RELEASE_DEPLOY_KEY`, `main` only): a run from another branch never gets it. `build.yml` and `github-release.yml` do not start on a tag: the release calls them, or run them by hand (Actions → Run workflow, with `version` for the image) to finish a release.
- After the first release, make the `ghcr.io` package public (Package settings → Change visibility), or Gladys cannot pull it.

## Troubleshooting

See [docs/en.md](docs/en.md#troubleshooting). Report issues with the versions of Gladys, of the integration and of ComfyUI, your graphics card, the result of "Test the connection" and the logs of the integration. Never paste your access token.

## Contributing

Issues and pull requests are welcome. Run `npm run format:check && npm run lint && npm test` before opening a pull request, and keep every external id and stored key unchanged (see [CLAUDE.md](CLAUDE.md)).

## Security

See [SECURITY.md](SECURITY.md): report vulnerabilities privately. ComfyUI has no authentication of its own: anyone on your network who reaches port 8188 can use it, with or without Gladys. Keep it on your local network (never open it to the Internet), or put it behind a reverse proxy that asks for a token and give that token to the integration (a `secret` field: never logged, never written to `/data`).

## Screenshots to come

The images above are illustrations, not screenshots. Real screenshots will go in `docs/assets/screenshots/` (PNG, 1280 × 800): `configuration.png` (address and "Test the connection"), `discovery.png`, `device.png` (the camera of the ComfyUI device), `scene.png` (the "Generate an image" action).

## License

[Apache License 2.0](LICENSE) — see also [NOTICE](NOTICE). ComfyUI is a project of Comfy Org (GPL-3.0); its routes come from its source code and `openapi.yaml`, no code was copied. Thanks to the Gladys documentation and SDK.
