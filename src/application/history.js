import { clone } from '../domain/numbers.js';
/** Session-local history; document opening and duplication explicitly reset it. */
export function createHistory(limit = 70) {
  return {
    past: [],
    future: [],
    remember(value) {
      this.past.push(clone(value));
      if (this.past.length > limit) this.past.shift();
      this.future = [];
    },
    undo(current) {
      if (!this.past.length) return null;
      this.future.push(clone(current));
      return clone(this.past.pop());
    },
    redo(current) {
      if (!this.future.length) return null;
      this.past.push(clone(current));
      return clone(this.future.pop());
    },
    clear() {
      this.past = [];
      this.future = [];
    },
  };
}
