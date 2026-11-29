// SPDX-License-Identifier: Apache-2.0
export class Events {
  #listeners = new Map();
  on(type, listener) {
    if (typeof listener !== "function")
      throw new TypeError("Listener must be a function");
    if (!this.#listeners.has(type)) this.#listeners.set(type, new Set());
    this.#listeners.get(type).add(listener);
    return () => this.#listeners.get(type)?.delete(listener);
  }
  emit(type, detail) {
    for (const listener of [...(this.#listeners.get(type) || [])]) {
      try {
        listener(detail);
      } catch (error) {
        globalThis.reportError?.(error);
      }
    }
  }
  clear() {
    this.#listeners.clear();
  }
}
