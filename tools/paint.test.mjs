// node --test tools/paint.test.mjs
// Exercise the shipped binary and its JS-facing return values without a browser.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test, { beforeEach } from "node:test";

const bytes = readFileSync(new URL("../vendor/zoey_wasm.wasm", import.meta.url));
const { instance } = await WebAssembly.instantiate(bytes);
const engine = instance.exports;
const width = 832;
const size = width * 1248 * 4;
const body = new Uint8Array(engine.memory.buffer, engine.get_body_rgba_ptr(), size);
const paint = new Uint8Array(engine.memory.buffer, engine.get_paint_rgba_ptr(), size);
const alpha = (x, y) => paint[4 * (y * width + x) + 3];
const dab = (x, y, zone, mode = 0) =>
  engine.paint_stroke(x, y, x, y, 44, 230, 50, 140, 0.7, zone, mode, 0, 1);

// A flat skin-colored input isolates the geometry masks from the doll's ink.
for (let i = 0; i < size; i += 4) body.set([242, 193, 154, 255], i);
engine.init_engine();
beforeEach(() => engine.clear_paint());

test("a miss and an empty eraser leave undo history untouched", () => {
  assert.equal(dab(200, 900, 1), 0);
  assert.equal(dab(310, 470, 4, 2), 0);
  assert.ok(!paint.some(Boolean));
});

test("shadow and face paint stay outside the eyeballs", () => {
  assert.equal(dab(331, 382, 2), 1);
  assert.equal(dab(504, 382, 2), 1);
  assert.ok(alpha(331, 382) > 0);
  assert.equal(alpha(331, 382), alpha(504, 382));
  dab(331, 415, 8);
  dab(504, 415, 8);
  assert.equal(alpha(331, 415), 0);
  assert.equal(alpha(504, 415), 0);
});

test("lipstick stays inside the smile and the eraser lightens it", () => {
  assert.equal(dab(418, 485, 1), 1);
  const tinted = alpha(418, 485);
  assert.ok(tinted > 0);
  assert.equal(alpha(418, 460), 0);
  assert.equal(alpha(418, 511), 0);
  assert.equal(dab(418, 485, 1, 2), 1);
  assert.ok(alpha(418, 485) < tinted);
});

test("blush layers softly without erasing existing face art", () => {
  dab(310, 470, 4);
  const first = alpha(310, 470);
  dab(310, 470, 4);
  assert.ok(first > 0 && alpha(310, 470) > first);
  for (let i = 0; i < 32; i++) dab(310, 470, 4);
  assert.ok(alpha(310, 470) <= 165);
  for (let i = 0; i < 12; i++) dab(310, 470, 8);
  const artwork = alpha(310, 470);
  dab(310, 470, 4);
  assert.ok(alpha(310, 470) >= artwork);
});
