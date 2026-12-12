// Coordinates are in runway units, +Y up and +Z towards the front row.
import { Vector3, MathUtils } from "../vendor/three.module.js";

const { lerp, clamp, smoothstep: ease } = MathUtils;
const vec = (x, y, z) => new Vector3(x, y, z);
const PI = Math.PI;
export const UNIT = 4.95 / 1248;
export const STEPS = 11;
export const LAST_MARK = 3.9;
export const THIGH = 0.46,
  SHIN = 0.448,
  UPPER_ARM = 0.375,
  FOREARM = 0.322;
export const walks = {
  bounce: {
    label: "🌈 Bounce",
    stride: 0.74,
    width: 0.152,
    rise: 0.086,
    clearance: 0.224,
    swing: 0.285,
    sway: 0.104,
    finish: "wave"
  },
  glide: {
    label: "🩰 Glide",
    stride: 0.69,
    width: 0.128,
    rise: 0.043,
    clearance: 0.113,
    swing: 0.166,
    sway: 0.076,
    finish: "bow"
  },
  groove: {
    label: "🎶 Groove",
    stride: 0.76,
    width: 0.202,
    rise: 0.092,
    clearance: 0.179,
    swing: 0.3,
    sway: 0.138,
    finish: "star"
  },
  strut: {
    label: "✨ Strut",
    stride: 0.805,
    width: 0.125,
    rise: 0.058,
    clearance: 0.147,
    swing: 0.227,
    sway: 0.12,
    finish: "hip"
  }
};

// Analytic two-link IK. The pole chooses a bend direction in the plane
// perpendicular to the reach. Clamp impossible targets without stretching.
export function solveLimb(start, target, pole, a, b) {
  const axis = target.clone().sub(start);
  const distance = axis.length();
  if (distance < 1e-7) axis.set(0, -1, 0);
  else axis.divideScalar(distance);
  const d = clamp(distance, Math.abs(a - b) + 1e-6, a + b - 1e-6);
  const along = (d * d + a * a - b * b) / (2 * d);
  const out = Math.sqrt(Math.max(0, a * a - along * along));
  const bend = pole.clone().addScaledVector(axis, -axis.dot(pole));
  if (bend.lengthSq() < 1e-9) {
    bend.set(Math.abs(axis.x) < 0.9 ? 1 : 0, 0, Math.abs(axis.x) < 0.9 ? 0 : 1);
    bend.addScaledVector(axis, -axis.dot(bend));
  }
  return {
    start,
    joint: start.clone().addScaledVector(axis, along).addScaledVector(bend.normalize(), out),
    end: start.clone().addScaledVector(axis, d)
  };
}

const windowed = (p, attack, release) => ease(p, 0, attack) * (1 - ease(p, release, 1));

// Each landing is a fixed world-space mark. Only the foot in flight can
// interpolate between two marks. Both feet start and finish under the hips.
function footprint(walk, n, side) {
  const last = n >= STEPS - 1;
  const width = n <= 0 || last ? 0.205 : walk.width;
  const track = clamp(n, 0, STEPS - 1) - (STEPS - 1);
  return vec(side * width, 0, LAST_MARK + track * walk.stride + (last ? side * 0.042 : 0));
}

export function gait({ beats, turn = 0, poseTime = 0, trick = 0, walk, sole, reduced = false }) {
  const n = Math.floor(beats),
    fraction = beats - n;
  const stance = n % 2 === 0 ? -1 : 1;
  const travel =
    beats < 1 ? (beats * beats) / 2 : beats > STEPS - 1 ? STEPS - 1 - (STEPS - beats) ** 2 / 2 : beats - 0.5;
  const z = LAST_MARK + (travel - (STEPS - 1)) * walk.stride;
  const moving = ease(beats, 0, 0.65) * (1 - ease(beats, STEPS - 0.65, STEPS));
  const orbit = reduced ? 0 : 2 * PI * ease(turn, 0.12, 0.88);
  const pivot = footprint(walk, n, stance);
  pivot.z -= z;
  const root = pivot.clone().sub(pivot.clone().applyAxisAngle(vec(0, 1, 0), orbit));
  root.z += z;
  const turnWeight = windowed(turn, 0.3, 0.72);
  const pose = ease(poseTime, 0, 0.58);
  const step = ease(fraction, 0.075, 0.96);
  const arc = Math.sin(PI * step);
  const lift = arc * walk.clearance;
  const ankles = (sole - 1022) * UNIT;
  const legs = [-1, 1].map((side) => {
    const planted = side === stance;
    const foot = planted
      ? pivot.clone()
      : footprint(walk, n - 1, side).lerp(footprint(walk, n + 1, side), step);
    if (!planted) {
      foot.z = lerp(foot.z - z, pivot.z - 0.2, turnWeight);
      foot.x = lerp(foot.x + side * 0.042 * arc, pivot.x + side * 0.31, turnWeight);
      foot.y = lerp(lift, 0.29, turnWeight);
    }
    const ankle = foot.clone();
    ankle.y += ankles;
    const roll = planted ? 0 : 0.185 * Math.sin(2 * PI * step) * arc + 0.2 * turnWeight;
    return { side, foot, ankle, roll };
  });

  // Shift the pelvis over the supporting foot and soften the knees at
  // contact, before a turn and again as the free foot comes down.
  const weight = moving * (1 - turnWeight);
  const shift = -Math.sin(PI * beats) * walk.sway * weight;
  const centerX = lerp(shift - 0.099 * pose, pivot.x * 0.82, turnWeight);
  const centerZ = lerp(0, pivot.z * 0.8, turnWeight);
  const dip = 0.078 * Math.sin(2 * PI * turn) ** 4 + 0.055 * Math.sin(PI * trick) ** 2;
  const height = ankles + 0.8 + walk.rise * arc * weight + 0.034 * (1 - moving) - dip;
  const pelvis = vec(centerX, height, centerZ);
  const twist = -0.044 * Math.cos(PI * beats) * weight;
  // A longer stride limits how high the hips can rise. Preserve contact
  // instead of letting an unreachable target pull a shoe off the floor.
  for (const leg of legs) {
    const x = centerX + leg.side * 0.205,
      z = centerZ + leg.side * twist;
    const reach = Math.sqrt(
      Math.max(0, (THIGH + SHIN - 0.012) ** 2 - (leg.ankle.x - x) ** 2 - (leg.ankle.z - z) ** 2)
    );
    pelvis.y = Math.min(pelvis.y, leg.ankle.y + reach);
  }
  for (const leg of legs) {
    const hip = pelvis.clone().add(vec(leg.side * 0.205, 0, leg.side * twist));
    leg.bones = solveLimb(hip, leg.ankle, vec(0.16 * leg.side, 0, 1), THIGH, SHIN);
  }
  return { root, orbit, pelvis, legs, weight, turnWeight, pose, z };
}

// An exact critically damped response for a fixed target. Used for the
// delayed movement of hair, fabric and held accessories as the hips turn.
export function follow(spring, target, frequency, dt) {
  const offset = spring.value - target;
  const change = spring.velocity + frequency * offset;
  const decay = Math.exp(-frequency * dt);
  spring.value = target + (offset + change * dt) * decay;
  spring.velocity = (spring.velocity - frequency * change * dt) * decay;
  return spring.value;
}

export function choreography(input) {
  const { walk, beats, turn, trick, time, poseTime, gesture, progress, cheer, freeHand, reduced } = input;
  const frame = gait(input);
  const { weight, turnWeight, pose, pelvis } = frame;
  const swing = Math.cos(PI * beats) * weight;
  const sway = Math.sin(PI * beats) * weight;
  const windup = Math.sin(PI * turn * 2);
  const pet = windowed(trick, 0.24, 0.69);
  const action = windowed(progress, 0.23, 0.71);
  const reaction = Math.abs(cheer);
  const finish = windowed(poseTime / 3.15, 0.24, 0.64);
  const accent = action || pet || turnWeight || reaction;
  const finale = finish * (1 - Math.max(action, pet, turnWeight, reaction));
  const bow = walk.finish === "bow" ? finale : 0;
  const groove = walk === walks.groove;
  const breathe = 0.009 * Math.sin(time * 3.8);
  const tilt = 0.047 * sway + 0.07 * pose + 0.165 * pet + 0.09 * cheer + 0.076 * windup;
  const shoulder = pelvis
    .clone()
    .add(vec(tilt, 0.713 + breathe - 0.129 * bow - 0.068 * pet, 0.172 + 0.23 * bow));
  const headRoll =
    -0.056 * sway +
    0.12 * pose -
    0.188 * pet -
    0.172 * cheer -
    0.11 * windup +
    (gesture === "kiss" ? 0.115 : -0.103) * action;
  const yaw = 0.092 * swing + 0.23 * pet + 0.18 * cheer + 0.22 * windup;
  const nod = 0.11 * pet + 0.165 * bow + 0.052 * action + 0.024 * Math.sin(time * 6) * reaction;
  const arms = [-1, 1].map((side) => {
    const start = shoulder
      .clone()
      .add(vec(side * 0.319, side * (0.044 * sway - 0.028 * pose), side * 0.07 * swing));
    const target = vec(
      0.338 + 0.042 * sway * side,
      -0.535 + (groove ? 0.056 : 0),
      side * swing * walk.swing + 0.048
    );
    let handAngle = -0.38;
    // All poses use mirrored offsets in the shoulder's local frame.
    function reach(x, y, z, angle, amount) {
      target.lerp(vec(x, y, z), amount);
      handAngle = lerp(handAngle, angle, amount);
    }
    const primary = side === freeHand;
    const wave = (value, clock) =>
      reach(
        0.57 + 0.065 * Math.sin(clock),
        0.195 + 0.029 * Math.cos(clock),
        0.177,
        1.98 + 0.37 * Math.cos(clock),
        value
      );
    function poseArms(kind, value, clock) {
      if (!value) return;
      if (kind === "kiss" && primary) {
        const release = ease(progress, 0.36, 0.67);
        reach(
          lerp(-0.205, 0.53, release),
          lerp(0.34, 0.11, release),
          0.271 + 0.16 * Math.sin(PI * release),
          lerp(2.66, 0.4, release),
          value
        );
      } else if (kind === "star") {
        reach(0.552, 0.245 + side * 0.067, 0.16, 1.24, value);
      } else if (kind === "bow") {
        reach(0.452, -0.395, 0.156, 0.24, value);
      } else if (kind === "wave" && primary) wave(value, clock);
      else if (kind === "heart") reach(-0.19, -0.095, 0.399, 2.64, value);
      else reach(0.051, -0.411, 0.238, -1.73, value);
    }
    poseArms(walk.finish, finale, poseTime * 10.5);
    if (side === Math.sign(cheer)) wave(reaction, time * 13);
    if (side === 1) reach(0.58, -0.185, 0.146, 0.08, pet);
    else reach(0.12, -0.459, 0.194, -0.65, pet);
    reach(0.616, 0.047, 0.15, 0.64, turnWeight);
    poseArms(gesture, action, progress * PI * 4);
    target.x *= side;
    // Arc the hand out in front of the body on its way up to the lips.
    // A straight interpolation would pass through the shoulder, flipping
    // the elbow as the reach crossed the pole.
    if (gesture === "kiss" && primary) {
      target.z += 0.32 * Math.sin(PI * action);
      target.x += side * 0.16 * Math.sin(PI * action);
    }
    // Keep a carried wand or handbag clear of the face and hair.
    if (input.held?.includes(side)) {
      target.y = Math.min(target.y, -0.265);
      target.x = side * Math.max(side * target.x, 0.365);
      handAngle = -0.28;
    }
    const pole = vec(side * 1.06, -0.78, gesture === "kiss" && primary ? -1.2 + 0.95 * action : -1.2);
    target.clampLength(0, UPPER_ARM + FOREARM - 0.008);
    return { side, handAngle, bones: solveLimb(start, target.add(start), pole, UPPER_ARM, FOREARM) };
  });
  const mood =
    action > 0.43
      ? { kiss: progress < 0.58 ? "kiss" : "grin", wave: "wink", star: "grin", heart: "joy" }[gesture]
      : pet > 0.35
        ? trick < 0.5
          ? "wow"
          : "joy"
        : turnWeight > 0.6
          ? "grin"
          : reaction > 0.45
            ? "grin"
            : finale > 0.56
              ? { wave: "wink", bow: "joy", star: "grin", hip: "smile" }[walk.finish]
              : null;
  return {
    ...frame,
    arms,
    headRoll,
    yaw,
    nod,
    shoulder,
    tilt,
    swing,
    sway,
    mood,
    blink: !accent && !reduced && (Math.abs(time - 1.23) < 0.059 || Math.abs(time - 4.05) < 0.059)
  };
}
