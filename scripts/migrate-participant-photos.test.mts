import { describe, expect, it } from "vite-plus/test";
import {
  chunkMigrationPlan,
  classifyParticipantPhoto,
  parseArgs,
  type PlannedParticipantMigration,
} from "./migrate-participant-photos.mts";

describe("classifyParticipantPhoto", () => {
  it("plans a move for non-empty inline photos", () => {
    const action = classifyParticipantPhoto({ photo: "  QUFBQQ==  " });
    expect(action).toEqual({
      kind: "move",
      photo: "QUFBQQ==",
      bytes: 8,
    });
  });

  it("plans clearing empty inline photo strings", () => {
    expect(classifyParticipantPhoto({ photo: "" })).toEqual({ kind: "clear-empty" });
    expect(classifyParticipantPhoto({ photo: "   " })).toEqual({ kind: "clear-empty" });
  });

  it("skips already-migrated documents without an inline photo field", () => {
    expect(classifyParticipantPhoto({ hasPhoto: true })).toEqual({ kind: "skip" });
    expect(classifyParticipantPhoto({ hasPhoto: false })).toEqual({ kind: "skip" });
    expect(classifyParticipantPhoto({})).toEqual({ kind: "skip" });
  });
});

describe("chunkMigrationPlan", () => {
  it("splits batches by both op count and payload byte budget", () => {
    const items: PlannedParticipantMigration[] = [
      { participantId: "p1", action: { kind: "move", photo: "a", bytes: 1_500_000 } },
      { participantId: "p2", action: { kind: "move", photo: "b", bytes: 1_500_000 } },
      { participantId: "p3", action: { kind: "move", photo: "c", bytes: 1_500_000 } },
      { participantId: "p4", action: { kind: "clear-empty" } },
    ];
    // 3 MB byte budget fits p1+p2 (~3.002 MB > 3 MB) -> split into [p1], [p2], [p3, p4]
    const chunks = chunkMigrationPlan(items, 10, 3_000_000);
    expect(chunks.map((c) => c.map((x) => x.participantId))).toEqual([
      ["p1"],
      ["p2"],
      ["p3", "p4"],
    ]);

    // Op budget of 3 fits 1 move (2 ops) + 1 clear (1 op), not 2 moves (4 ops)
    const opChunks = chunkMigrationPlan(items, 3, 100_000_000);
    expect(opChunks.map((c) => c.map((x) => x.participantId))).toEqual([
      ["p1"],
      ["p2"],
      ["p3", "p4"],
    ]);
  });
});

describe("parseArgs", () => {
  it("defaults to dry-run mode and accepts --apply, --project, and --event", () => {
    expect(parseArgs([])).toMatchObject({ apply: false, event: null });
    expect(
      parseArgs(["--project", "demo-fip-hifz", "--event", "perf-2026", "--apply"])
    ).toEqual({
      project: "demo-fip-hifz",
      event: "perf-2026",
      apply: true,
    });
  });

  it("rejects missing values and positional arguments", () => {
    expect(() => parseArgs(["--event"])).toThrow(/Missing value/);
    expect(() => parseArgs(["unexpected"])).toThrow(/Unexpected positional/);
  });
});
