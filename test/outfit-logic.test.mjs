import test from "node:test";
import assert from "node:assert/strict";
import { requiredSlotsFor, SLOT_CATEGORIES, slotForItem } from "../outfit-logic.mjs";

test("temperature selects only the necessary clothing layers", () => {
  assert.deepEqual(requiredSlotsFor("Hot"), ["base", "bottoms", "shoes"]);
  assert.deepEqual(requiredSlotsFor("Warm"), ["base", "bottoms", "shoes"]);
  assert.deepEqual(requiredSlotsFor("Cool"), ["base", "middle", "bottoms", "shoes"]);
  assert.deepEqual(requiredSlotsFor("Cold"), ["base", "middle", "outer", "bottoms", "shoes"]);
  assert.deepEqual(requiredSlotsFor("Freezing", true), ["base", "middle", "outer", "bottoms", "shoes", "accessories"]);
  assert.deepEqual(requiredSlotsFor("Freezing"), ["base", "middle", "outer", "bottoms", "shoes"]);
});

test("wardrobe categories map to distinct clothing roles", () => {
  assert.equal(slotForItem({ category: "T-Shirts" }), "base");
  assert.equal(slotForItem({ category: "Sweaters" }), "middle");
  assert.equal(slotForItem({ category: "Coats" }), "outer");
  assert.equal(slotForItem({ category: "Jeans" }), "bottoms");
  assert.equal(slotForItem({ category: "Boots" }), "shoes");
  assert.equal(slotForItem({ category: "Hats" }), "accessories");
  assert.equal(slotForItem({ category: "Cardigans" }), "");
  assert.equal(slotForItem({ category: "Vests" }), "");
  assert.equal(Object.values(SLOT_CATEGORIES).flat().length, 15);
});
