// SPDX-License-Identifier: Apache-2.0
import { frameNetumAscii } from "./netum-commands.js";
const entry = (label, text, effect, note = "") =>
  Object.freeze({ label, text, effect, note });
export const RESEARCH_COMMANDS = Object.freeze({
  firmware: entry("Read firmware version", "$SW#VER", "query"),
  battery: entry(
    "Read battery level",
    "%BAT_VOL#",
    "query",
    "Captured response: BAT_VOL=3.93V 55% followed by CR. Automatic hardware response routing is not enabled yet.",
  ),
  sleepSetting: entry("Read idle / sleep setting", "$RF#ST", "query"),
  module: entry(
    "Read hardware scan-module identity",
    "%MODULESN#",
    "query",
    "Identifies hardware module, not current trigger/scan mode.",
  ),
  interface: entry("Read transport / interface setting", "%#IFSNO$", "query"),
  beep: entry(
    "Custom beep",
    "$BUZZ#B",
    "momentary",
    "Audible beep observed at SDK parameter values 1, 10, 20 and 25. This argument is not a verified volume control. Set Low/Medium/High beeper volume separately, then send Custom beep.",
  ),
  volumeMute: entry("Mute beeper", "$BUZZ#0", "setting"),
  volumeHigh: entry(
    "High beeper volume",
    "$BUZZ#1",
    "setting",
    "Sets volume; does not itself play a beep. Send Custom beep afterward to hear it.",
  ),
  volumeMedium: entry(
    "Medium beeper volume",
    "$BUZZ#2",
    "setting",
    "Sets volume; does not itself play a beep. Send Custom beep afterward to hear it.",
  ),
  volumeLow: entry(
    "Low beeper volume",
    "$BUZZ#3",
    "setting",
    "Sets volume; does not itself play a beep. Send Custom beep afterward to hear it.",
  ),
  disableSleep: entry(
    "Disable automatic sleep",
    "$RF#ST00",
    "setting",
    "May change battery use; restore an idle timeout after testing if desired.",
  ),
  idle1: entry("Sleep after 1 minute idle", "$RF#ST02", "setting"),
  idle3: entry("Sleep after 3 minutes idle", "$RF#ST06", "setting"),
  idle5: entry("Sleep after 5 minutes idle", "$RF#ST10", "setting"),
  idle10: entry("Sleep after 10 minutes idle", "$RF#ST20", "setting"),
  sdkHeld: entry(
    "SDK key-held scan mode",
    "%SCMD#00#",
    "setting",
    "Source-documented mode; not a verified mode query or proof of the module’s effective configuration.",
  ),
  sdkContinuous: entry("SDK continuous scan mode", "%SCMD#01#", "setting"),
  sdkPulse: entry("SDK key-pulse scan mode", "%SCMD#02#", "setting"),
  sdkHost: entry(
    "SDK host-trigger mode",
    "%SCMD#03#",
    "setting",
    "May change physical trigger behavior. Restore SDK key-held mode or use the manual trigger barcode afterward.",
  ),
  triggerScan: entry(
    "Software-trigger one scan window",
    "%SCANTM#",
    "momentary",
    "Starts an immediate 1–7 second scan attempt. It does not select a persistent scan mode.",
  ),
  powerOff: entry(
    "Power off scanner now",
    "$POWER#OFF",
    "power",
    "Expected to disconnect. A disconnect alone does not establish that the unit powered off.",
  ),
});
export function buildResearchCommand(command, parameters = {}) {
  const spec = RESEARCH_COMMANDS[command];
  if (!spec) throw new Error("Command is not in the documented allowlist");
  let text = spec.text;
  if (command === "beep") {
    const level = parameters.level ?? 1;
    if (!Number.isInteger(level) || level < 0 || level > 26)
      throw new Error("Beep level must be 0–26");
    text += String.fromCharCode(level + 0x30);
  }
  if (command === "triggerScan") {
    const seconds = parameters.seconds ?? 1;
    if (!Number.isInteger(seconds) || seconds < 1 || seconds > 7)
      throw new Error("Scan duration must be 1–7 seconds");
    text += seconds + "#";
  }
  return { command, text, effect: spec.effect, bytes: frameNetumAscii(text) };
}
