import { searchNesting } from '../engine/nesting-search.js';
self.onmessage = async ({ data }) => {
  try {
    const iterator = searchNesting(data.rows, data.settings, {
        incumbent: data.incumbent,
        incumbentSettings: data.incumbentSettings,
      }),
      start = Date.now();
    let lastPosted = start;
    let step;
    do {
      step = iterator.next();
      if (!step.done) {
        const p = step.value;
        if (p.layouts || Date.now() - lastPosted > 100) {
          self.postMessage({ type: 'progress', ...p });
          lastPosted = Date.now();
        }
        await new Promise((r) => setTimeout(r, 0));
      }
    } while (!step.done);
    self.postMessage({ type: 'done', ...step.value });
  } catch (e) {
    self.postMessage({ type: 'error', message: e.message });
  }
};
