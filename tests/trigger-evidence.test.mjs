import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  createReadingEventCounter,
  cleanupEvidence,
} from "../trigger-evidence.js";
const report = JSON.parse(
  await readFile(
    new URL("./fixtures/netum-c212-trigger-events.json", import.meta.url),
    "utf8",
  ),
);
test("captured scan-start events survive every byte boundary and ordinary data produces none", () => {
  for (const bytewise of [false, true]) {
    const counter = createReadingEventCounter();
    let total = 0;
    for (const record of report.records.filter((r) => r.kind === "RX")) {
      const bytes = record.data.bytes;
      total += bytewise
        ? bytes.reduce((n, b) => n + counter.push([b]), 0)
        : counter.push(bytes);
    }
    assert.equal(total, 17);
  }
});
test("cleanup verdict follows observed events rather than the user-marked disabled flag", () => {
  const phases = report.phases.map((p) => ({ ...p, referenceEventPackets: 0 }));
  const counter = createReadingEventCounter();
  for (const record of report.records.filter((r) => r.kind === "RX")) {
    const count = counter.push(record.data.bytes);
    const phase = phases.find((p) => p.id === record.phaseId);
    if (phase) phase.referenceEventPackets += count;
  }
  assert.equal(
    phases.find((p) => p.step === "on-taps").referenceEventPackets,
    5,
  );
  assert.equal(
    phases.find((p) => p.step === "on-hold").referenceEventPackets,
    1,
  );
  assert.equal(
    phases.find((p) => p.step === "on-success").referenceEventPackets,
    5,
  );
  assert.equal(report.reportedEventState, "disabled");
  assert.deepEqual(cleanupEvidence(phases), {
    status: "events-still-observed",
    eventCount: 5,
  });
  assert.equal(cleanupEvidence([]).status, "not-tested");
});
