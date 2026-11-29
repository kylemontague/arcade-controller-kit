import { test } from "node:test";
import assert from "node:assert/strict";
import {
  createControllerSession,
  DEFAULT_PROFILE,
  validateSessionConfiguration,
} from "../sdk/index.js";
import { keyboardFallbackChoices } from "../keyboard-fallback.js";
function fixture() {
  const target = new EventTarget(),
    document = new EventTarget();
  document.hasFocus = () => true;
  const controls = createControllerSession({
    configuration: {
      version: 1,
      sources: [
        { id: "scanner", type: "scanner" },
        { id: "pedal", type: "pedal", profile: DEFAULT_PROFILE },
      ],
      slots: [{ id: "one", required: ["scanner", "pedal"], assignments: {} }],
    },
    environment: { target, document },
    simulation: true,
  });
  return {
    controls,
    key(type, code) {
      const event = new Event(type, { cancelable: true });
      Object.assign(event, { code, repeat: false });
      target.dispatchEvent(event);
      return event;
    },
  };
}
test("keyboard replacement keeps scanner connected, accepts held input and persists its kind", async () => {
  const { controls, key } = fixture();
  await controls.connectScanner("scanner");
  controls.resume();
  controls.configurePedalSource("pedal", {
    inputKind: "keyboard",
    mode: "held-key",
    pressCode: "Space",
    releaseCode: "Space",
  });
  assert.equal(controls.getState().sources.scanner.scanner.connected, true);
  assert.equal(controls.getState().paused, false);
  key("keydown", "Space");
  key("keyup", "Space");
  assert.equal(controls.getState().sources.pedal.pedal.ready, true);
  controls.assign("one", { scanner: "scanner", pedal: "pedal" });
  assert.equal(controls.getState().slots.one.inputKind, "keyboard");
  key("keydown", "Space");
  assert.equal(controls.getState().slots.one.pedal.pressed, true);
  key("keyup", "Space");
  assert.equal(controls.getState().slots.one.pedal.pressed, false);
  const saved = validateSessionConfiguration(controls.getConfiguration());
  assert.equal(
    saved.sources.find((s) => s.id === "pedal").inputKind,
    "keyboard",
  );
  assert.throws(
    () =>
      controls.configurePedalSource("pedal", {
        mode: "held-key",
        pressCode: "KeyX",
        releaseCode: "KeyX",
      }),
    /unassigned/,
  );
  controls.destroy();
});
test("separate keyboard signals remain active after keyup and release only on mapped signal", async () => {
  const { controls, key } = fixture();
  controls.resume();
  controls.configurePedalSource("pedal", {
    mode: "double-trigger",
    pressCode: "KeyW",
    releaseCode: "KeyS",
  });
  key("keydown", "KeyS");
  key("keyup", "KeyS");
  key("keydown", "KeyW");
  key("keyup", "KeyW");
  assert.equal(controls.getState().sources.pedal.pedal.pressed, true);
  key("keydown", "KeyS");
  assert.equal(controls.getState().sources.pedal.pedal.pressed, false);
  controls.destroy();
});
test("default fallback choices avoid sharing a held key between the first two players", () => {
  assert.equal(keyboardFallbackChoices(0)[0].pressCode, "Space");
  assert.equal(keyboardFallbackChoices(1)[0].pressCode, "ArrowUp");
});
test('keyboard enrollment ignores other unassigned pedals',async()=>{
 const target=new EventTarget(),document=new EventTarget();document.hasFocus=()=>true;
 const profile=structuredClone(DEFAULT_PROFILE);profile.pedal.pressCode='KeyN';profile.pedal.releaseCode='KeyM';
 const controls=createControllerSession({configuration:{version:1,sources:[{id:'scanner',type:'scanner'},{id:'pedal',type:'pedal'},{id:'other',type:'pedal',profile}],slots:[{id:'one',required:['scanner','pedal'],assignments:{}}]},simulation:true,environment:{target,document}});
 await controls.connectScanner('scanner');controls.resume();controls.configurePedalSource('pedal',{mode:'held-key',pressCode:'Space',releaseCode:'Space'});
 const key=type=>{const e=new Event(type,{cancelable:true});Object.assign(e,{code:'Space',repeat:false});target.dispatchEvent(e);};key('keyup');
 controls.join.start('one',{token:'CKJOIN:keyboard',pedalSourceId:'pedal'});controls.simulateScan('scanner','CKJOIN:keyboard');controls.simulatePedal('other',true);assert.equal(controls.join.getState().phase,'pedal-press');key('keydown');key('keyup');controls.simulateScan('scanner','CKJOIN:keyboard');key('keydown');key('keyup');assert.equal(controls.getState().slots.one.assignments.pedal,'pedal');controls.destroy();
});
