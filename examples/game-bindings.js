// Game-side helpers; each receives already-normalized controller input.
// These are integration sketches, not complete games or commercial game assets.
export function updateDuckHunt(controls, game) {
  const frame = controls.readFrame();
  if (!frame.ready) return;
  for (const scan of frame.scans) game.handleScannedTarget(scan.value);
}
export function updateCoverShooter(controls, game, coverInput) {
  const frame = coverInput.readFrame();
  game.setInCover(!coverInput.isExposed());
  if (!frame.ready) return;
  for (const target of frame.targets) game.handleScannedTarget(target.value);
}
export function attachScanListener(controls, game) {
  // Construct controls with delivery:'events'. Game lifecycle decides when to resume.
  return controls.on("scan", (scan) => {
    if (controls.getState().ready) game.handleScannedTarget(scan.value);
  });
}
