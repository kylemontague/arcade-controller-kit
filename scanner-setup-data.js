export const MANUAL_URL =
  "https://cdn.shopify.com/s/files/1/2144/8019/files/NT-1228BL_Full_Manual_V2.27.pdf?v=1644137515";
export const STEPS = Object.freeze({
  modeTrigger: {
    id: "scan-trigger",
    title: "Manual trigger mode",
    file: "scan-trigger.png",
    page: 10,
    printed: 5,
    instruction:
      "Scan the manual configuration code to select this mode. Verify the scanner’s behavior afterward.",
  },
  modeAuto: {
    id: "scan-auto",
    title: "Auto-sense mode",
    file: "scan-auto.png",
    page: 10,
    printed: 5,
    instruction:
      "Scan the manual configuration code to select this mode. Verify the scanner’s behavior afterward.",
  },
  modeContinuous: {
    id: "scan-continuous",
    title: "Continuous mode",
    file: "scan-continuous.png",
    page: 10,
    printed: 5,
    instruction:
      "Scan the manual configuration code to select this mode. Verify the scanner’s behavior afterward.",
  },

  usb: {
    id: "usb-virtual-com",
    title: "Select USB virtual COM mode",
    file: "usb-virtual-com.png",
    page: 7,
    printed: 2,
    instruction:
      "Scan this code, connect the data cable, then choose the serial port in the tool. Serial settings and output framing still need verification.",
  },
  transmission: {
    id: "bluetooth-transmission",
    title: "Select Bluetooth transmission",
    file: "bluetooth-transmission.png",
    page: 7,
    printed: 2,
    instruction: "Scan this first to select the Bluetooth connection path.",
  },
  ble: {
    id: "ble-mode",
    title: "Select BLE mode",
    file: "ble-mode.png",
    page: 9,
    printed: 4,
    instruction: "Scan this next to select BLE for our browser adapter.",
  },
  reset1: {
    id: "reset-1",
    title: "Factory reset · code 1 of 4",
    file: "reset-1.png",
    page: 15,
    printed: 10,
    instruction:
      "Scan the first reset code. Continue through all four codes in order.",
  },
  reset2: {
    id: "reset-2",
    title: "Factory reset · code 2 of 4",
    file: "reset-2.png",
    page: 15,
    printed: 10,
    instruction: "Scan the second reset code.",
  },
  reset3: {
    id: "reset-3",
    title: "Factory reset · code 3 of 4",
    file: "reset-3.png",
    page: 16,
    printed: 11,
    instruction: "Scan the third reset code.",
  },
  reset4: {
    id: "reset-4",
    title: "Factory reset · code 4 of 4",
    file: "reset-4.png",
    page: 16,
    printed: 11,
    instruction:
      "Scan the final reset code. Next, restore the Bluetooth connection settings.",
  },
  mute: {
    id: "beep-off",
    title: "Sound off",
    file: "beep-off.png",
    page: 15,
    printed: 10,
    instruction: "Optional: scan this to mute the beeper.",
  },
  sound: {
    id: "beep-high",
    title: "High sound volume",
    file: "beep-high.png",
    page: 15,
    printed: 10,
    instruction: "Optional: scan this to select high beeper volume.",
  },
});
export const BLE_SEQUENCE = Object.freeze(["transmission", "ble"]);
export const RESET_SEQUENCE = Object.freeze([
  "reset1",
  "reset2",
  "reset3",
  "reset4",
  ...BLE_SEQUENCE,
]);
