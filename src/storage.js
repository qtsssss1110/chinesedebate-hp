(function (root) {
  'use strict';
  const R = typeof module !== 'undefined' ? require('./records.js') : root.DebateRecords;
  const D = typeof module !== 'undefined' ? require('./engine.js') : root.Debate;
  const KEY = 'hp-debate-v1';
  const MAX_UNDO = 50;
  const MAX_SAVED_CHARS = 1000000;

  function decode(raw) {
    const data = JSON.parse(raw);
    if (!data || !Array.isArray(data.history)) throw Error('本地记录的撤回历史无效。');
    // Local recovery retains the deadline; file imports freeze exported time instead.
    const match = R.validateMatch(data.match, {preserveRunning: true});
    const start = Math.max(0, data.history.length - MAX_UNDO);
    const history = data.history.slice(start).map(entry => R.validateMatch(entry));
    const historyLabels = history.map((_, i) => {
      const label = data.historyLabels?.[start + i];
      return typeof label === 'string' && label.length <= 1000 ? label : '上一步操作';
    });
    return {match, history, historyLabels};
  }

  function save(storage, match, snapshots, labels) {
    let history = snapshots.slice(-MAX_UNDO);
    let historyLabels = labels.slice(-history.length);
    if (!history.length) historyLabels = [];
    const originalLength = snapshots.length;
    const trim = () => {
      const count = Math.max(1, Math.ceil(history.length / 2));
      history = history.slice(count);
      historyLabels = historyLabels.slice(count);
    };
    let raw = JSON.stringify({match, history, historyLabels});
    while (raw.length > MAX_SAVED_CHARS && history.length) {
      trim();
      raw = JSON.stringify({match, history, historyLabels});
    }
    for (;;) {
      try {
        storage.setItem(KEY, raw);
        return {ok: true, raw, history, historyLabels, trimmed: originalLength - history.length};
      } catch (error) {
        const quota = error.name === 'QuotaExceededError' || error.code === 22 || error.code === 1014;
        if (!quota || !history.length) return {ok: false, error, history, historyLabels};
        // Retrying setItem is atomic: a failed attempt leaves the old record intact.
        trim();
        raw = JSON.stringify({match, history, historyLabels});
      }
    }
  }

  function clearFinished(storage, expectedRaw) {
    try {
      const raw = storage.getItem(KEY);
      if (raw === null) return {ok: true, removed: false};
      // A stale tab must not delete a different match saved by another tab.
      if (raw !== expectedRaw) return {ok: false, changed: true};
      const data = JSON.parse(raw);
      if (!D.derive(R.validateMatch(data.match)).winner) return {ok: true, removed: false};
      storage.removeItem(KEY);
      return {ok: true, removed: true};
    } catch (error) {
      return {ok: false, error};
    }
  }

  const api = {KEY, MAX_UNDO, MAX_SAVED_CHARS, decode, save, clearFinished};
  if (typeof module !== 'undefined') module.exports = api;
  else root.DebateStorage = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
