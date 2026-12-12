// A fill is saved as a color and a seed point in the original 240px drawing.
// Replaying it alongside brush strokes keeps old drawings editable and small.
export function applyBucket({data, width, height}, hex, at = null) {
  const rgb = [1, 3, 5].map(n => parseInt(hex.slice(n, n + 2), 16));
  const same = i => data[i] === rgb[0] && data[i+1] === rgb[1] && data[i+2] === rgb[2];
  if (!at) {
    // Recolor every mark, keeping its opacity and any erased holes.
    let art = false, changed = false;
    for (let i = 0; i < data.length; i += 4) {
      if (!data[i+3]) continue;
      art = true;
      if (same(i)) continue;
      data.set(rgb, i);
      changed = true;
    }
    return changed ? "paint" : art ? "same" : "fabric";
  }

  const [x,y] = at;
  if (x < 0 || y < 0 || x >= width || y >= height) return "same";
  const seed = y * width + x;
  const source = seed * 4;
  const clear = data[source+3] < 120;
  if (!clear && same(source)) return "same";

  // Visit each pixel at most once. A clear region reaching the edge is
  // the cloth behind the artwork, not a square to stamp on every tile.
  const visited = new Uint8Array(width * height);
  const queue = new Uint32Array(width * height);
  let count = 0;
  function visit(p) {
    if (visited[p]) return;
    visited[p] = 1;
    const i = p * 4;
    if (clear) {
      if (data[i+3] >= 120) return;
    } else if (!data[i+3] || Math.abs(data[i] - data[source]) > 30 ||
      Math.abs(data[i+1] - data[source+1]) > 30 || Math.abs(data[i+2] - data[source+2]) > 30) {
      return;
    }
    queue[count++] = p;
  }
  visit(seed);
  for (let cursor = 0; cursor < count; cursor++) {
    const p = queue[cursor], col = p % width;
    const top = p < width, bottom = p >= (height-1) * width;
    if (clear && (top || bottom || col === 0 || col === width-1)) return "fabric";
    if (col > 0) visit(p-1);
    if (col < width-1) visit(p+1);
    if (!top) visit(p-width);
    if (!bottom) visit(p+width);
  }
  for (let n = 0; n < count; n++) {
    const i = queue[n]*4;
    data.set(rgb,i);
    if (clear) data[i+3] = 255;
  }
  return "paint";
}
