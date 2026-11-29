import { test } from "node:test";
import assert from "node:assert/strict";
import { describePedal,normalizePedalKeyCode } from "../source-status.js";
import { createControllerSession, DEFAULT_PROFILE } from "../sdk/index.js";
test("pedal presentation distinguishes not started, paused, waiting, pressed and released", () => {
  assert.equal(describePedal().label, "Not started");
  const state = {
    paused: false,
    destroyed: false,
    pedal: { pressed: false, ready: false },
  };
  assert.match(describePedal({ state, paused: true }).label, /Paused/);
  assert.match(describePedal({ state }).label, /waiting for release/);
  state.pedal.ready = true;
  assert.equal(describePedal({ state }).label, "RELEASED");
  state.pedal.pressed = true;
  assert.equal(describePedal({ state }).label, "PRESSED");
  assert.match(describePedal({ state, simulated: true }).hint, /Simulated/);
});
test("unassigned physical pedal exposes diagnostic keys and live state before enrollment", () => {
  const target = new EventTarget(),
    document = new EventTarget();
  document.hasFocus = () => true;
  const controls = createControllerSession({
    configuration: {
      version: 1,
      sources: [{ id: "pedal", type: "pedal", profile: DEFAULT_PROFILE }],
      slots: [{ id: "one", required: ["pedal"], assignments: {} }],
    },
    environment: { target, document },
  });
  const key = (type, code) => {
    const e = new Event(type, { cancelable: true });
    Object.assign(e, { code, repeat: false });
    target.dispatchEvent(e);
  };
  let diagnostic,
    lastState,
    gameInputs = 0;
  controls.on("sourceinput", (e) => (diagnostic = e));
  controls.on("status", (s) => (lastState = s));
  controls.on("pedalchange", () => gameInputs++);
  controls.resume();
  key("keydown", "KeyB");
  key("keyup", "KeyB");
  key("keydown", "KeyV");
  key("keyup", "KeyV");
  assert.equal(diagnostic.sourceId, "pedal");
  assert.equal(diagnostic.code, "KeyV");
  assert.equal(lastState.sources.pedal.pedal.ready, true);
  key("keydown", "KeyB");
  assert.equal(lastState.sources.pedal.pedal.pressed, true);
  assert.equal(gameInputs, 0);
  key("keydown", "KeyV");
  assert.equal(lastState.sources.pedal.pedal.pressed, false);
  controls.destroy();
});
test('moving focus between page buttons does not disarm; actual window blur still does',()=>{
 class WindowTarget extends EventTarget {
  listeners=[];
  addEventListener(type,fn,capture){this.listeners.push({type,fn,capture});super.addEventListener(type,fn,capture);}
  descendantBlur(){for(const entry of this.listeners)if(entry.type==='blur'&&entry.capture)entry.fn({target:{tagName:'BUTTON'}});}
 }
 const target=new WindowTarget(),document=new EventTarget();document.hasFocus=()=>true;
 const controls=createControllerSession({configuration:{version:1,sources:[{id:'pedal',type:'pedal',profile:DEFAULT_PROFILE},{id:'scanner',type:'scanner'}],slots:[{id:'one',required:['scanner','pedal'],assignments:{}}]},environment:{target,document}});
 controls.resume();target.descendantBlur();assert.equal(controls.getState().paused,false);
 assert.equal(controls.join.start('one',{token:'CKJOIN:focus'}).phase,'scan');
 target.dispatchEvent(new Event('blur'));assert.equal(controls.getState().paused,true);assert.equal(controls.join.getState(),null);controls.destroy();
});

test('setup translates ordinary letter entries into browser key codes',()=>{assert.equal(normalizePedalKeyCode(' b '),'KeyB');assert.equal(normalizePedalKeyCode('v'),'KeyV');assert.equal(normalizePedalKeyCode('KeyN'),'KeyN');});
