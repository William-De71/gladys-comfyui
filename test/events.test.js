// The scene events of the finished runs: data, limits, and no loop.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { eventOf, TRIGGERS, SOURCES } from '../src/events.js';

const RUN = {
  id: 'abc',
  source: SOURCES.WIDGET,
  prompt: 'a red fox',
  workflow: 'built_in',
  workflowName: 'Built-in (text to image)',
  seed: 42,
  status: 'success',
  duration: 8.4,
  imageUrl: 'http://h:8188/view?filename=a.png&subfolder=&type=output',
};

/**
 * @description The limits of publishSceneEvent: flat, ≤ 30 keys, scalars, strings ≤ 1000.
 * @param {object} data - The data.
 */
function assertBounded(data) {
  assert.ok(Object.keys(data).length <= 30);
  for (const [key, value] of Object.entries(data)) {
    assert.ok(
      value === null || ['string', 'number', 'boolean'].includes(typeof value),
      `${key} is a scalar`,
    );
    if (typeof value === 'string') assert.ok(value.length <= 1000, key);
    if (typeof value === 'number') assert.ok(Number.isFinite(value), key);
  }
}

test('a run with an image: "image ready" with its details', () => {
  const event = eventOf(RUN);
  assert.equal(event.key, TRIGGERS.IMAGE_READY);
  assert.deepEqual(event.data, {
    run_id: 'abc',
    source: 'widget',
    workflow: 'built_in',
    workflow_name: 'Built-in (text to image)',
    prompt: 'a red fox',
    seed: 42,
    duration_seconds: 8.4,
    image_url: RUN.imageUrl,
  });
  assertBounded(event.data);
});

test('a failed or stopped run: "generation failed" with the error and the node', () => {
  const failed = eventOf({
    ...RUN,
    status: 'error',
    error: 'CUDA out of memory',
    nodeType: 'KSampler',
  });
  assert.equal(failed.key, TRIGGERS.GENERATION_FAILED);
  assert.equal(failed.data.error, 'CUDA out of memory');
  assert.equal(failed.data.node_type, 'KSampler');
  assertBounded(failed.data);
  const stopped = eventOf({ ...RUN, status: 'interrupted', error: null, source: SOURCES.COMFYUI });
  assert.equal(stopped.data.error, 'interrupted');
  assert.equal(stopped.data.source, 'comfyui');
});

test('never for a run a scene asked for (no loop), nor for a run in progress', () => {
  assert.equal(eventOf({ ...RUN, source: SOURCES.SCENE }), null);
  assert.equal(eventOf({ ...RUN, status: 'running' }), null);
  assert.equal(eventOf(null), null);
});

test('long texts are cut, unknown numbers are null', () => {
  const event = eventOf({
    ...RUN,
    prompt: 'x'.repeat(5000),
    seed: null,
    duration: null,
    imageUrl: undefined,
  });
  assert.equal(event.data.prompt.length, 1000);
  assert.equal(event.data.seed, null);
  assert.equal(event.data.duration_seconds, null);
  assert.equal(event.data.image_url, '');
  assertBounded(event.data);
});
