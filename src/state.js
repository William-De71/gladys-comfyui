// -----------------------------------------------------------------------------
// What the integration remembers across restarts, under /data (the only
// writable place of the container):
//   - /data/state.json (mode 0600):
//       `seen`  the ids of the finished runs already handled (the last 200),
//               so a restart never fires the triggers of old images again;
//       `ready` whether `seen` holds the baseline (nothing fires before);
//       `runs`  the last 12 runs (text, workflow, seed, source, outcome,
//               duration, saved image), newest first;
//       `last`  the text and the workflow of the last run started from Gladys
//               (the defaults of the widget form);
//   - /data/images/<run id>.jpg: the small JPEG of the runs kept, the image
//     the camera, the widgets and the history show again after a restart.
// A missing or unreadable file is an empty state.
// -----------------------------------------------------------------------------

import {
  readFileSync,
  writeFileSync,
  renameSync,
  mkdirSync,
  readdirSync,
  unlinkSync,
} from 'node:fs';
import { dirname, join } from 'node:path';

const DEFAULT_PATH = '/data/state.json';
const MAX_SEEN = 200;
const MAX_RUNS = 12;
const ID_PATTERN = /^[A-Za-z0-9-]{1,64}$/;

const isObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

/**
 * @description Create the store.
 * @param {object} [options] - Options.
 * @param {string|null} [options.path] - The file (null: memory only, tests).
 * @param {object} [options.logger] - Logger.
 * @returns {object} The store.
 */
function createState({ path = DEFAULT_PATH, logger = null } = {}) {
  let data = { seen: [], ready: false, runs: [], last: {} };
  let dirty = false;
  // Memory copies of the images (always, and the only copy without a path).
  const images = new Map();
  const imageDir = path ? join(dirname(path), 'images') : null;

  if (path) {
    try {
      const parsed = JSON.parse(readFileSync(path, 'utf8'));
      data = {
        seen: Array.isArray(parsed?.seen) ? parsed.seen.filter((id) => typeof id === 'string') : [],
        ready: parsed?.ready === true,
        runs: Array.isArray(parsed?.runs) ? parsed.runs.filter(isObject).slice(0, MAX_RUNS) : [],
        last: isObject(parsed?.last) ? parsed.last : {},
      };
    } catch (err) {
      if (err.code !== 'ENOENT') logger?.warn(`Unreadable ${path}, starting afresh`);
    }
  }

  const imageFile = (id) => (imageDir && ID_PATTERN.test(id) ? join(imageDir, `${id}.jpg`) : null);

  /** @description Delete the images of the runs no longer kept. */
  function pruneImages() {
    const kept = new Set(data.runs.map((run) => run.id));
    for (const id of images.keys()) if (!kept.has(id)) images.delete(id);
    if (!imageDir) return;
    let files;
    try {
      files = readdirSync(imageDir);
    } catch {
      return;
    }
    for (const file of files) {
      if (file.endsWith('.jpg') && !kept.has(file.slice(0, -4))) {
        try {
          unlinkSync(join(imageDir, file));
        } catch {
          // a file that cannot be deleted is tried again next time
        }
      }
    }
  }

  return {
    /** @returns {boolean} The baseline of the finished runs is known. */
    isReady: () => data.ready,
    /** @param {string} id - A run. @returns {boolean} Already handled. */
    hasSeen: (id) => data.seen.includes(id),
    /**
     * @description Mark runs as handled.
     * @param {string[]} ids - The runs.
     */
    markSeen(ids) {
      const fresh = ids.filter((id) => !data.seen.includes(id));
      if (fresh.length === 0 && data.ready) return;
      data.seen = [...data.seen, ...fresh].slice(-MAX_SEEN);
      data.ready = true;
      dirty = true;
    },
    /** @returns {object[]} The last runs, newest first. */
    runs: () => data.runs,
    /** @param {string} id - A run. @returns {object|null} The run. */
    run: (id) => data.runs.find((run) => run.id === id) ?? null,
    /**
     * @description Add or update a run (newest first, 12 kept).
     * @param {object} run - The run ({ id, ... }).
     */
    saveRun(run) {
      const others = data.runs.filter((item) => item.id !== run.id);
      const previous = data.runs.find((item) => item.id === run.id);
      const next = previous ? { ...previous, ...run } : run;
      data.runs = (
        previous ? data.runs.map((item) => (item.id === run.id ? next : item)) : [next, ...others]
      ).slice(0, MAX_RUNS);
      dirty = true;
      pruneImages();
    },
    /** @returns {object} The last text and workflow used from Gladys. */
    last: () => data.last,
    /** @param {object} value - { prompt, workflow }. */
    setLast(value) {
      if (JSON.stringify(value) === JSON.stringify(data.last)) return;
      data.last = value;
      dirty = true;
    },
    /**
     * @description Keep the JPEG of a run.
     * @param {string} id - The run.
     * @param {Buffer} jpeg - The image.
     */
    saveImage(id, jpeg) {
      images.set(id, jpeg);
      const file = imageFile(id);
      if (!file) return;
      try {
        mkdirSync(dirname(file), { recursive: true });
        writeFileSync(file, jpeg, { mode: 0o600 });
      } catch (err) {
        logger?.warn(`Unable to write the image ${id}: ${err.message}`);
      }
    },
    /**
     * @param {string} id - A run.
     * @returns {Buffer|null} Its JPEG.
     */
    image(id) {
      if (images.has(id)) return images.get(id);
      const file = imageFile(id);
      if (!file) return null;
      try {
        const jpeg = readFileSync(file);
        images.set(id, jpeg);
        return jpeg;
      } catch {
        return null;
      }
    },
    /** @description Write the file when something changed (atomically). */
    save() {
      if (!dirty || !path) return;
      try {
        mkdirSync(dirname(path), { recursive: true });
        const temporary = `${path}.tmp`;
        writeFileSync(temporary, JSON.stringify(data), { mode: 0o600 });
        renameSync(temporary, path);
        dirty = false;
      } catch (err) {
        logger?.warn(`Unable to write ${path}: ${err.message}`);
      }
    },
  };
}

export { DEFAULT_PATH, MAX_SEEN, MAX_RUNS, createState };
