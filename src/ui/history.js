// Undo / redo over plain JSON snapshots.
export function createHistory(initial, limit = 100) {
  let past = [], future = [], present = JSON.stringify(initial);
  return {
    push(state) {
      const next = JSON.stringify(state);
      if (next === present) return;
      past.push(present);
      if (past.length > limit) past.shift();
      present = next;
      future = [];
    },
    undo() {
      if (!past.length) return null;
      future.push(present);
      present = past.pop();
      return JSON.parse(present);
    },
    redo() {
      if (!future.length) return null;
      past.push(present);
      present = future.pop();
      return JSON.parse(present);
    },
    get canUndo() { return past.length > 0; },
    get canRedo() { return future.length > 0; },
  };
}
