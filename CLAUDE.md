# CLAUDE.md

Project rules for coding assistants (Claude Code reads this file) and for human
contributors.

## What this is

A Gladys Assistant **external integration** for ComfyUI, the open-source image
generation tool: a Node.js service (Node 22+, ESM, no build step) that runs in
its own sandboxed Docker container and talks to Gladys through
[`@gladysassistant/integration-sdk`](https://github.com/GladysAssistant/integration-sdk-js),
its only runtime dependency. It queues images on ONE ComfyUI server of the
user's network, through the HTTP and WebSocket routes of ComfyUI's
`server.py` (documented in its `openapi.yaml`), and shows them in Gladys.
Transport: local. ComfyUI has no authentication: an optional Bearer token is
sent for a reverse proxy.

## Commands

```bash
npm install
npm test                                  # node --test, the built-in runner
node --test test/app.test.js              # one file
DEBUG=gladys-integration-sdk npm test     # with the SDK debug logs
npm run coverage                          # tests with the coverage of node --test
npm run lint                              # ESLint
npm run format:check                      # Prettier, as the CI runs it
npm run format                            # Prettier, fix in place
npx github:GladysAssistant/integration-store . --skip-image-check   # store checks
scripts/build-cover.sh                    # cover.jpg from docs/assets/cover.svg
docs/illustrations/render.sh              # docs/assets/widgets.<lang>.png
node .github/scripts/release.mjs next     # the version the next release would get
```

A real ComfyUI for manual tests runs on the processor
(`python main.py --cpu --listen`); a workflow `EmptyImage → SaveImage` with
`{{prompt}}` in `filename_prefix` needs no model.

## Architecture

```
index.js                SDK wiring only (new GladysIntegration + createApp)
src/app.js              every handler, registered before connect(); the
                        WebSocket (status, execution_start, progress,
                        execution_*), the 15 s clock (reconnection with a
                        backoff, queue without socket, stats), the finished
                        runs (/history), generation, actions, widgets
src/comfyui-api.js      the HTTP + WebSocket client: routes without the /api
                        prefix (every ComfyUI version), Bearer token, JPEG
                        through /view?preview=jpeg;q, error classes; never
                        logs the token
src/workflow.js         pure functions: built-in text-to-image graph, pasted
                        workflows (API format), text and seed injection,
                        preview branch, reading history entries
src/device.js           the server device, its features and states
src/events.js           scene trigger data and action keys
src/widgets.js          image, history and server widgets
src/state.js            /data/state.json (runs handled, last 12 runs, last
                        text) + /data/images/<run>.jpg
src/config.js           configuration (server, token, built-in workflow,
                        three workflows, follow_all, language)
src/i18n.js             runtime texts, en / fr / de / es
gladys-assistant-integration.json   manifest
docs/{en,fr,de,es}.md   user documentation, re-hosted by the store
docs/illustrations/     generated widget images (render.sh, gen.mjs, render.js)
.github/scripts/release.mjs         version, changelog, bump (tested in test/)
```

## Rules

- **External ids are forever**, and so is every key users store: the device
  external id `ext:<selector>:server:comfyui`, the feature keys (`image`,
  `status`, `queue`, `last_duration`), feature `category` / `type` / `unit` /
  `min` / `max` / `step`, the keys of `config_schema` (`workflow_1`…), the
  select values (`built_in`, `workflow_N`), `actions`, the widgets, the
  widget button actions (`generate`, `variation`, `stop`, `clear_queue`,
  `free_memory`), the scene triggers (fields, variables) and scene actions
  (fields, options, outputs). `test/structure.test.js` compares them to
  `test/fixtures/discovery.baseline.json`: never update the baseline to make a
  test pass without a documented migration.
- **No loop**: a run a SCENE asked for never fires `image_ready` nor
  `generation_failed` (the scene has the outputs of its action). The source of
  a run is known BEFORE it is queued (Gladys chooses its id): a fast run can
  finish before the answer of POST /prompt.
- **Each finished run is handled once**: its id goes to `seen` in /data; the
  first reading of /history is the baseline (nothing fires for older runs).
- **The camera image is ≤ 110 000 bytes of JPEG** (150 KB of base64): the
  runs Gladys queues get a preview branch (ImageScaleToTotalPixels 0.25 MP →
  PreviewImage, only the inputs the server declares); the JPEG quality steps
  down 85 → 20; too large even then: no camera image, the trigger still fires.
- **The scene action waits at most 105 s** (its timeout is 120 s), then
  answers `queued`; the image still reaches the camera.
- **`should_poll` stays false**: the WebSocket drives everything; the clock
  only reconnects (5 s doubling to 5 min) and reads the queue while the socket
  is down. `/system_stats` every 5 minutes.
- **The access token** is a `secret`: never logged, never in /data, never in
  a URL (the `image_url` output has none), never in an error message.
- **Category / type pairs**: `camera` / `image` (publishCameraImage only),
  `text` / `text` published as `{ text }`, `counter-sensor` / `integer`
  without unit, `duration` / `decimal` in seconds.
- **Widget forms**: every text of a button form is a multi-language object;
  placeholders ≤ 40 characters, image `alt` ≤ 100.
- **Gladys does not pass DEBUG / LOG_LEVEL to the container**: never tell a
  store user to set them; "Test the connection" is the diagnostic button.
- **The container rootfs is read-only.** Write only under `/data`.
- **Four languages.** Every user-facing text (manifest, runtime messages in
  `src/i18n.js`, `docs/*.md`, README) exists in English, French, German and
  Spanish. `test/i18n.test.js` checks it.
- **Widget images.** After any change to the content of a widget, run
  `docs/illustrations/render.sh` again and look at the four PNG files.
- **No copied code.** The protocol facts come from the ComfyUI source code
  (GPL-3.0) and its `openapi.yaml`, checked against a running ComfyUI.
- **Versions belong to the Release workflow**: never edit `version` in
  `package.json`, the lockfile or the manifest, nor the `docker_image` tag.
  The version stays below 1.0.0 until the maintainer runs the Release workflow
  with `release-as: 1.0.0`.
- **Changelog.** Never edit CHANGELOG.md by hand, it is generated at the
  release. Write the PR title as the line the user will read.
- **Commits and PR titles** follow Conventional Commits, in English: `feat` ->
  minor, `fix` / `perf` -> patch, `!` or `BREAKING CHANGE:` -> major (minor
  below 1.0.0); `docs`, `chore`, `ci`, `test`, `style`, `refactor`, `build`
  release nothing.
- **Manifest.** Texts are objects `{ "en", "fr", "de", "es" }`; the catalog
  `description` holds 10 to 100 characters per language; the file stays under
  100 KB. `>=5.3.0`; no `countries`; no permission, no webhook. Transport:
  `["local"]`.
- **CI smoke test.** `ci.yml` counts the features (4) and states (3) of the
  server device in the Docker image: update it with the features.
- **Forum drafts** (`.github/forum-*.md`) are never committed.
- **Style.** Prettier formats, ESLint catches mistakes. Comments explain why,
  in English. Tests never touch the network.
