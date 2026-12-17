import test from "node:test";
import assert from "node:assert/strict";
import { scoreColorHarmony } from "../color-harmony.mjs";

test("scores neutral and analogous outfit colors with rule-based explanations", () => {
  const neutral = scoreColorHarmony([{ color: "Navy" }, { color: "White" }]);
  assert.equal(neutral.score, 90);
  assert.match(neutral.explanation, /balanced neutrals/);

  const analogous = scoreColorHarmony([{ color: "Blue" }, { color: "Purple" }]);
  assert.equal(analogous.score, 84);
  assert.match(analogous.explanation, /neighboring hues/);
});

test("scores complementary colors deterministically and ignores unknown colors", () => {
  const first = scoreColorHarmony([{ color: "Blue" }, { color: "Orange" }]);
  const second = scoreColorHarmony([{ color: "Blue" }, { color: "Orange" }]);
  assert.deepEqual(first, second);
  assert.equal(first.score, 90);
  assert.match(first.explanation, /complementary contrast/);
  assert.equal(scoreColorHarmony([{ color: "Unclear" }, { color: "" }]), null);
});
