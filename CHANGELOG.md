# Changelog

All notable changes to this integration are documented in this file. The format
follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions
follow [Semantic Versioning](https://semver.org/). This file is generated at
each release from the Conventional Commits: do not edit it by hand.

## [0.1.0] - unreleased

### Added

- ComfyUI on your own network: the address of the server (and an optional Bearer token for a reverse proxy), its WebSocket followed live with an automatic reconnection, a "Test the connection" button that lists the checkpoints and checks your workflows.
- Generate an image from a scene or from the dashboard: a built-in text-to-image workflow for Stable Diffusion 1.5 and SDXL checkpoints (size, steps, CFG, sampler, scheduler, negative prompt), or up to three of your own workflows exported with "Export (API)", where the text goes in {{prompt}} or in the text encoders of the sampler (Flux included) and every sampler gets the seed.
- One ComfyUI device: the last image as a camera image (small JPEG, ready for "Send a camera image"), the status, the queue and the duration of the last generation.
- Scene triggers: an image is ready, a generation fails — for the images asked from the dashboard or made in ComfyUI itself, never for those a scene asked for.
- Scene actions: generate an image (waits up to 105 s and returns the seed, the duration and the address of the full image), stop the generation (and clear the queue), free the memory of the graphics card.
- Dashboard widgets: the generated image with a "Generate" form and a "Variation" button, the latest 12 images as a grid with their details, and the server (queue, free VRAM and RAM, last duration, stop, clear, free the memory).
- English, French, German and Spanish everywhere: settings, devices, widgets, scenes and documentation.

[0.1.0]: https://github.com/William-De71/gladys-comfyui/releases/tag/v0.1.0
