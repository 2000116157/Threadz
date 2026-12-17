import test from "node:test";
import assert from "node:assert/strict";
import { getBackgroundRemoval } from "../enhance.js";

test("loads the named removeBackground export from the CDN module", () => {
  const removeBackground = () => {};
  assert.equal(getBackgroundRemoval({ removeBackground }), removeBackground);
});

test("accepts a default export for compatible library builds", () => {
  const removeBackground = () => {};
  assert.equal(getBackgroundRemoval({ default: removeBackground }), removeBackground);
});

test("reports the exports when the removal function is missing", () => {
  assert.throws(
    () => getBackgroundRemoval({ preload() {} }),
    /no callable removeBackground export \(exports: preload\)/,
  );
});
