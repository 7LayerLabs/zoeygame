// node --test tools/motion.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { Vector3 } from "../vendor/three.module.js";
import {
  choreography,
  gait,
  solveLimb,
  walks,
  follow,
  STEPS,
  THIGH,
  SHIN,
  UPPER_ARM,
  FOREARM,
  UNIT
} from "../js/motion.js";

const yAxis = new Vector3(0, 1, 0);
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, a + " != " + b);
const world = (frame, point) => point.clone().applyAxisAngle(yAxis, frame.orbit).add(frame.root);
const base = {
  walk: walks.bounce,
  sole: 1097,
  freeHand: 1,
  beats: 0,
  trick: 0,
  turn: 0,
  cheer: 0,
  poseTime: 0,
  time: 0,
  progress: 0
};

function checkLengths({ start, joint, end }, a, b) {
  close(start.distanceTo(joint), a);
  close(joint.distanceTo(end), b);
}

test("IK handles an unreachable hand, a folded arm and a pole parallel to the target", () => {
  const start = new Vector3();
  for (const target of [new Vector3(0, 2, 0), new Vector3(), new Vector3(0, -0.45, 0)]) {
    const limb = solveLimb(start, target, yAxis, UPPER_ARM, FOREARM);
    checkLengths(limb, UPPER_ARM, FOREARM);
    if (target.y < 0) close(limb.end.distanceTo(target), 0);
  }
});

for (const [key, walk] of Object.entries(walks)) {
  test(key + " keeps each supporting sole on a fixed mark, including the first and last steps", () => {
    for (const sole of [1084, 1097]) {
      for (let n = 0; n < STEPS; n++) {
        let planted;
        for (let s = 0; s <= 40; s++) {
          const frame = gait({ walk, sole, beats: n + s / 40 });
          const leg = frame.legs[n % 2];
          const foot = world(frame, leg.bones.end);
          planted ??= foot;
          close(foot.distanceTo(planted), 0);
          close(foot.y, (sole - 1022) * UNIT);
          for (const current of frame.legs) {
            checkLengths(current.bones, THIGH, SHIN);
            close(current.bones.end.distanceTo(current.ankle), 0);
            assert.ok(current.foot.y >= 0);
          }
        }
      }
    }
  });
}

test("a twirl rotates about the planted foot, returning to the same stride", () => {
  for (const beats of [0, 1.2, 5.5, 8.92, STEPS]) {
    const support = Math.floor(beats) % 2;
    const first = gait({ ...base, beats });
    const pivot = world(first, first.legs[support].bones.end);
    for (let t = 0; t <= 48; t++) {
      const frame = gait({ ...base, beats, turn: t / 48 });
      close(pivot.distanceTo(world(frame, frame.legs[support].bones.end)), 0);
      if (t === 48) close(first.root.distanceTo(frame.root), 0);
    }
    close(gait({ ...base, beats, turn: 0.52, reduced: true }).orbit, 0);
  }
});

test("arms swing opposite the leading foot and gestures blend back into the walk", () => {
  for (const walk of Object.values(walks)) {
    const land = choreography({ ...base, walk, beats: 3 });
    assert.ok(land.arms[1].bones.end.z < land.arms[0].bones.end.z);
    for (const gesture of ["kiss", "wave", "heart", "star"]) {
      const input = { ...base, walk, gesture };
      for (const freeHand of [-1, 1]) {
        let prev;
        for (let i = 0; i <= 150; i++) {
          const frame = choreography({ ...input, freeHand, beats: 1.5 + i / 50, progress: i / 150 });
          frame.arms.forEach(({ bones }, index) => {
            checkLengths(bones, UPPER_ARM, FOREARM);
            if (prev)
              assert.ok(
                bones.joint.distanceTo(prev.arms[index].bones.joint) < 0.105,
                gesture + " elbow jumped"
              );
          });
          prev = frame;
        }
        const idle = choreography({ ...base, walk, freeHand, beats: 4.5 });
        close(prev.arms[0].bones.end.distanceTo(idle.arms[0].bones.end), 0);
        close(prev.arms[1].bones.end.distanceTo(idle.arms[1].bones.end), 0);
        assert.equal(prev.mood, null);
      }
    }
  }
});

test("a pet trick has an anticipation and a delighted response, with no saved expression changes", () => {
  assert.equal(choreography({ ...base, trick: 0.28 }).mood, "wow");
  assert.equal(choreography({ ...base, trick: 0.65 }).mood, "joy");
  assert.equal(choreography({ ...base, trick: 1 }).mood, null);
  assert.ok(choreography({ ...base, cheer: -1 }).yaw < 0);
  assert.ok(choreography({ ...base, cheer: 1 }).yaw > 0);
});

test("follow-through is independent of frame rate for a fixed target", () => {
  const a = { value: 0.3, velocity: 2 },
    b = { ...a };
  follow(a, 0.6, 11, 0.12);
  for (let i = 0; i < 12; i++) follow(b, 0.6, 11, 0.01);
  close(a.value, b.value);
  close(a.velocity, b.velocity);
});
