// SPDX-License-Identifier: Apache-2.0
import { Events } from "./events.js";
const editing = (target) =>
  Boolean(
    target?.closest?.('input, textarea, select, [contenteditable="true"]'),
  );
export class PedalAdapter extends Events {
  #config;
  #target;
  #document;
  #handlers;
  #armed = false;
  #pressed = false;
  #active = false;
  constructor(
    config,
    { target = globalThis.window, document = globalThis.document } = {},
  ) {
    super();
    this.#config = { ...config };
    this.#target = target;
    this.#document = document;
    this.#handlers = {
      keydown: (e) => this.#key(e, true),
      keyup: (e) => this.#key(e, false),
      blur: (event) => {
        // Element blur also traverses window in the capture phase.
        // Only losing focus on the window should disarm controller input.
        if (event.target === this.#target) this.disarm("focus-lost");
      },
      pagehide: () => this.disarm("page-hidden"),
      visibilitychange: () => {
        if (this.#document.hidden) this.disarm("page-hidden");
      },
    };
    for (const type of ["keydown", "keyup", "blur", "pagehide"])
      target.addEventListener(
        type,
        this.#handlers[type],
        type === "keydown" || type === "keyup",
      );
    document.addEventListener(
      "visibilitychange",
      this.#handlers.visibilitychange,
    );
  }
  get state() {
    return { pressed: this.#pressed, armed: this.#armed, active: this.#active };
  }
  arm() {
    if (!this.#config.enabled)
      throw new Error("Pedal is disabled in this profile");
    if (this.#document.hidden || this.#document.hasFocus?.() === false)
      throw new Error("Focus this page before starting");
    this.disarm("arming-reset");
    this.#armed = true;
    this.#active = false;
    this.emit("status", { ...this.state, reason: "awaiting-release" });
  }
  disarm(reason = "stopped") {
    this.#armed = false;
    this.#active = false;
    // Always send a reset, including when the last received state was already released.
    this.#pressed = false;
    this.emit("change", { ...this.state, reason, reset: true });
    this.emit("status", { ...this.state, reason });
  }
  #key(e, down) {
    if (!this.#armed) return;
    if (down && e.code === "Escape") {
      e.preventDefault();
      this.disarm("escape");
      return;
    }
    if (editing(e.target)) {
      this.disarm("editing-field");
      return;
    }
    if (e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return;
    const c = this.#config;
    if (
      e.code !== c.pressCode &&
      !(c.mode === "double-trigger" && e.code === c.releaseCode)
    )
      return;
    e.preventDefault();
    this.emit("input", {
      code: e.code,
      edge: down ? "down" : "up",
      repeat: Boolean(e.repeat),
      time: Date.now(),
    });
    if (e.repeat) return;
    const release =
      c.mode === "double-trigger"
        ? down && e.code === c.releaseCode
        : !down && e.code === c.pressCode;
    const press = down && e.code === c.pressCode;
    // Require an observed release after every arm. Never guess the physical state.
    if (!this.#active) {
      if (release) {
        this.#active = true;
        this.emit("status", { ...this.state, reason: "ready" });
      }
      return;
    }
    if (release || press) {
      const next = !release;
      if (this.#pressed !== next) {
        this.#pressed = next;
        this.emit("change", {
          ...this.state,
          reason: next ? "press-signal" : "release-signal",
          reset: false,
        });
      }
    }
  }
  destroy() {
    this.disarm("destroyed");
    for (const type of ["keydown", "keyup", "blur", "pagehide"])
      this.#target.removeEventListener(
        type,
        this.#handlers[type],
        type === "keydown" || type === "keyup",
      );
    this.#document.removeEventListener(
      "visibilitychange",
      this.#handlers.visibilitychange,
    );
    this.clear();
  }
}
