/** Worker source is embedded by the build, including direct file:// launches. */
export function createNestingJob() {
  let worker = null,
    best = null,
    timer = null,
    finish = null;
  function stop(commit = true) {
    if (!worker) return;
    worker.terminate();
    worker = null;
    clearTimeout(timer);
    if (commit && best) finish(best, true);
    else if (commit) finish(null, true);
  }
  return {
    stop,
    start(
      rows,
      settings,
      { progress, done, error, stillCurrent = () => true, incumbent, incumbentSettings },
    ) {
      stop(false);
      best = null;
      finish = done;
      let url;
      try {
        url = URL.createObjectURL(new Blob([__FDS_NEST_WORKER__], { type: 'text/javascript' }));
        worker = new Worker(url);
        URL.revokeObjectURL(url);
      } catch (e) {
        if (url) URL.revokeObjectURL(url);
        error('تعذر تشغيل البحث في Worker: ' + e.message);
        return;
      }
      worker.onmessage = ({ data }) => {
        try {
          if (!stillCurrent()) {
            stop(false);
            error('تغيّرت بيانات الأمر؛ أعد التوزيع بالإعدادات الحالية.');
            return;
          }
          if (data.type === 'error') {
            stop(false);
            error(data.message);
            return;
          }
          if (data.layouts) best = data.layouts;
          if (data.type === 'done') {
            stop(false);
            done(best, false, data);
          } else progress(data);
        } catch (e) {
          stop(false);
          error(e.message || 'تعذر التحقق من نتيجة البحث.');
        }
      };
      worker.onerror = (e) => {
        stop(false);
        error(e.message || 'تعذر تشغيل Worker.');
      };
      // Hard UI-side stop even if the worker is inside a long candidate evaluation.
      timer = setTimeout(() => stop(true), (settings.timeMs || 5000) + 3000);
      worker.postMessage({ rows, settings, incumbent, incumbentSettings });
    },
  };
}
