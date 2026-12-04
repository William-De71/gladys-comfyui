// -----------------------------------------------------------------------------
// Scene triggers and actions of the ComfyUI integration.
//
// Triggers (one event per finished run, never twice: /data keeps the runs
// already handled):
//   - image_ready        a run finished with an image;
//   - generation_failed  a run failed or was interrupted.
// Their `source` says who asked for the image: `widget` (the dashboard form)
// or `comfyui` (ComfyUI itself or another tool, with "Follow every image").
// A run a SCENE asked for never fires them: a scene bound to "image ready"
// that generates an image would loop through the integration. The scene that
// asked already has the result in the outputs of its action.
//
// Actions: generate an image, stop the current generation, free the memory.
// The keys, fields, options, variables and outputs are forever.
// -----------------------------------------------------------------------------

const TRIGGERS = { IMAGE_READY: 'image_ready', GENERATION_FAILED: 'generation_failed' };
const SCENE_ACTIONS = {
  GENERATE: 'generate_image',
  STOP: 'stop_generation',
  FREE_MEMORY: 'free_memory',
};
const SOURCES = { SCENE: 'scene', WIDGET: 'widget', COMFYUI: 'comfyui' };
// Wait for the image at most this long in the action (its timeout is 120 s).
const ACTION_WAIT_MS = 105 * 1000;

const text = (value, max = 1000) => (typeof value === 'string' ? value.slice(0, max) : '');

/**
 * @description The data of a scene event for a finished run.
 * @param {object} run - The run ({ id, prompt, workflow, workflowName, seed,
 *   source, status, duration, error, nodeType, imageUrl }).
 * @returns {{key: string, data: object}|null} The event, or null (a run a
 *   scene asked for, or still running).
 */
function eventOf(run) {
  if (!run || run.source === SOURCES.SCENE) return null;
  const common = {
    run_id: text(run.id, 100),
    source: run.source,
    workflow: text(run.workflow, 40),
    workflow_name: text(run.workflowName, 100),
    prompt: text(run.prompt),
  };
  if (run.status === 'success') {
    return {
      key: TRIGGERS.IMAGE_READY,
      data: {
        ...common,
        seed: Number.isFinite(run.seed) ? run.seed : null,
        duration_seconds: Number.isFinite(run.duration) ? run.duration : null,
        image_url: text(run.imageUrl),
      },
    };
  }
  if (run.status === 'error' || run.status === 'interrupted') {
    return {
      key: TRIGGERS.GENERATION_FAILED,
      data: {
        ...common,
        error: text(run.error ?? run.status, 300),
        node_type: text(run.nodeType, 100),
      },
    };
  }
  return null;
}

export { TRIGGERS, SCENE_ACTIONS, SOURCES, ACTION_WAIT_MS, eventOf };
