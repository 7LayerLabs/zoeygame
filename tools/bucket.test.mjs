import test from "node:test";
import assert from "node:assert/strict";
import { applyBucket } from "../js/bucket.js";

function canvas(width, height) {
  const data = new Uint8ClampedArray(width * height * 4);
  const offset = (x,y) => 4 * (x + y * width);
  return {
    data, width, height,
    color: (x,y) => [...data.slice(offset(x,y), offset(x,y)+4)],
    mark: (x,y,c) => data.set(c,offset(x,y))
  };
}
const berry = [223,35,90,255];
const blue = [21,94,216,255];
const empty = [0,0,0,0];

test("bucket fills a closed shape and leaves its outline and fabric intact", () => {
  const art = canvas(9,9);
  for (let n=2; n<=6; n++) {
    for (const [x,y] of [[n,2],[n,6],[2,n],[6,n]]) art.mark(x,y,berry);
  }
  assert.equal(applyBucket(art, "#155ed8", [4,4]),"paint");
  assert.deepEqual(art.color(3,5),blue);
  assert.deepEqual(art.color(2,2),berry);
  assert.deepEqual(art.color(0,1),empty);
  const before = art.data.slice();
  assert.equal(applyBucket(art, "#155ed8", [3,5]),"same");
  assert.equal(applyBucket(art, "#155ed8", [0,1]),"fabric");
  assert.deepEqual(art.data,before);
});

test("a single tap changes one connected color without crossing a gap", () => {
  const art = canvas(5,3);
  art.mark(0,0,berry);
  art.mark(1,0,berry);
  art.mark(2,1,berry);
  art.mark(0,1,[255,180,0,255]);
  assert.equal(applyBucket(art,"#155ed8",[0,0]),"paint");
  assert.deepEqual(art.color(1,0),blue);
  assert.deepEqual(art.color(2,1),berry);
  assert.deepEqual(art.color(0,1),[255,180,0,255]);
});

test("All recolors every mark, including soft edges, without filling erased holes", () => {
  const art = canvas(240,240);
  assert.equal(applyBucket(art,"#155ed8"),"fabric");
  art.mark(5,4,berry);
  art.mark(239,239,[200,100,50,65]);
  assert.equal(applyBucket(art,"#155ed8"),"paint");
  assert.deepEqual(art.color(5,4),blue);
  assert.deepEqual(art.color(239,239),[21,94,216,65]);
  assert.deepEqual(art.color(6,5),empty);
  assert.equal(applyBucket(art,"#155ed8"),"same");
});

test("an open outline reaches the cloth, and a large fill is iterative", () => {
  const art = canvas(240,240);
  for(let i=0; i<240*240; i++) art.data.set(berry,i*4);
  for(let i=0; i<=120; i++) art.mark(120,i,empty);
  assert.equal(applyBucket(art,"#155ed8",[120,120]),"fabric");
  assert.equal(applyBucket(art,"#155ed8",[0,0]),"paint");
  assert.deepEqual(art.color(239,239),blue);
  assert.deepEqual(art.color(120,100),empty);
});
