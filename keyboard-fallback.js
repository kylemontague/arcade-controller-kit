// SPDX-License-Identifier: Apache-2.0
export function keyboardFallbackChoices(index, configured) {
  const held = index === 0 ? "Space" : "ArrowUp",
    press = index === 0 ? "KeyW" : "ArrowUp",
    release = index === 0 ? "KeyS" : "ArrowDown";
  const label = (code) => code.replace(/^Key/, "");
  if (configured)
    return [
      {
        ...configured,
        label:
          configured.label ??
          `Use ${label(configured.pressCode)} keyboard control`,
      },
    ];
  return [
    {
      mode: "held-key",
      pressCode: held,
      releaseCode: held,
      label: `Hold ${held}`,
    },
    {
      mode: "double-trigger",
      pressCode: press,
      releaseCode: release,
      label: `${label(press)} to activate / ${label(release)} to release`,
    },
  ];
}
