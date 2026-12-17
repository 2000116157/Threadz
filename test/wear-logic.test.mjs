import test from "node:test";
import assert from "node:assert/strict";
import { recentWearRecords, wearCountByItem, wearPenalty } from "../wear-logic.mjs";

test("counts item uses, sorts recent wears, and penalizes recent repeats", () => {
  const outfits = [
    { id: "look-a", items: ["shirt", "jeans"], wearHistory: [{ id: "w1", wornAt: "2026-12-15T00:00:00.000Z" }] },
    { id: "look-b", items: ["shirt", "shorts"], wearHistory: [{ id: "w2", wornAt: "2026-11-01T00:00:00.000Z" }] },
  ];
  assert.equal(wearCountByItem(outfits).get("shirt"), 2);
  assert.equal(wearCountByItem(outfits).get("jeans"), 1);
  assert.equal(recentWearRecords(outfits)[0].outfit.id, "look-a");
  assert.ok(wearPenalty("shirt", outfits, Date.parse("2026-12-16T00:00:00.000Z")) >
    wearPenalty("jeans", outfits, Date.parse("2026-12-16T00:00:00.000Z")));
});
