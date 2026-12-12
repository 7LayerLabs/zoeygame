import * as THREE from "../vendor/three.module.js";
import { compositeDoll, DOLL_W, DOLL_H } from "./dollEngine.js?v=9";
import { drawPet } from "./pets.js?v=9";

import { choreography, follow, walks, UNIT } from "./motion.js";
const SOLES = {
  ballet: 1093,
  boots: 1086,
  flats: 1087,
  heels: 1084,
  rainboots: 1084,
  slides: 1097,
  sneakers: 1088
};
const PI = Math.PI;
const smooth = THREE.MathUtils.smoothstep;
const TAU = 2 * Math.PI;

function texture(width = DOLL_W, height = DOLL_H) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  return tex;
}

// Each surface retains its own UVs. Rig coordinates are in native doll pixels.
function surface(tex, x, y, w, h, cols, rows, order) {
  const geo = new THREE.PlaneGeometry(1, 1, cols, rows);
  const uv = geo.attributes.uv;
  const rest = [];
  for (let i = 0; i < uv.count; i++) {
    const px = x + w * uv.getX(i),
      py = y + h * (1 - uv.getY(i));
    uv.setXY(i, px / DOLL_W, 1 - py / DOLL_H);
    rest.push({ x: px - 417, y: py });
  }
  geo.attributes.position.setUsage(THREE.DynamicDrawUsage);
  const mesh = new THREE.Mesh(
    geo,
    new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      alphaTest: 0.035,
      // Camera-side lights and confetti can pass between the lens and
      // the performer during an orbit. Keep the inked layers unobscured.
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      side: THREE.DoubleSide
    })
  );
  mesh.frustumCulled = false;
  mesh.renderOrder = order;
  mesh.userData.rest = rest;
  return mesh;
}

function footShadow(parent) {
  const mesh = new THREE.Mesh(
    new THREE.CircleGeometry(0.26, 24),
    new THREE.MeshBasicMaterial({ color: 0x3c072f, transparent: true, opacity: 0.33, depthWrite: false })
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.scale.y = 0.64;
  parent.add(mesh);
  return mesh;
}

const spring = () => ({ value: 0, velocity: 0 });
const lerp = THREE.MathUtils.lerp;

// Bind each source vertex once in the local space of its limb. The long
// axis follows the bones. The transverse axis preserves the inked outline.
function bindLimb(mesh, side, arm) {
  mesh.userData.rest.forEach((v) => {
    const dx = v.x * side - (arm ? 80 : 53);
    const dy = v.y - (arm ? 640 : 820);
    v.along = arm ? dx * 0.54 + dy * 0.842 : dy;
    v.across = (arm ? dx * 0.842 - dy * 0.54 : dx) * UNIT;
    v.elbow = smooth(v.along, arm ? 73 : 86, arm ? 104 : 123);
    v.tip = smooth(v.along, arm ? 148 : 181, arm ? 174 : 202);
  });
  return mesh;
}

function link(a, b, length, side) {
  const dx = b.x - a.x,
    dy = b.y - a.y;
  const width = Math.max(0.001, Math.hypot(dx, dy));
  return {
    x: dx / length,
    y: dy / length,
    z: (b.z - a.z) / length,
    nx: (-side * dy) / width,
    ny: (side * dx) / width
  };
}

function skinLimb(mesh, limb, arm) {
  const {
    side,
    bones: { start, joint, end }
  } = limb;
  const bend = arm ? 89 : 104;
  const tip = arm ? 162 : 202;
  const upper = link(start, joint, bend, side);
  const lower = link(joint, end, tip - bend, side);
  // Keep the shoes and hands rigid beyond the ankle/wrist.
  const angle = arm ? limb.handAngle - 0.6 : -Math.PI / 2 - limb.roll;
  const tx = Math.cos(angle) * side,
    ty = Math.sin(angle);
  const pos = mesh.geometry.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const { along: t, across: w, elbow, tip: rigid } = mesh.userData.rest[i];
    const x = lerp(
      start.x + upper.x * t + upper.nx * w,
      joint.x + lower.x * (t - bend) + lower.nx * w,
      elbow
    );
    const y = lerp(
      start.y + upper.y * t + upper.ny * w,
      joint.y + lower.y * (t - bend) + lower.ny * w,
      elbow
    );
    const z = lerp(start.z + upper.z * t, joint.z + lower.z * (t - bend), elbow);
    const u = (t - tip) * UNIT;
    pos.setXYZ(
      i,
      lerp(x, end.x + tx * u - side * ty * w, rigid),
      lerp(y, end.y + ty * u + side * tx * w, rigid),
      lerp(z, end.z, rigid)
    );
  }
  pos.needsUpdate = true;
}

function propTexture(atlas, side) {
  const wand = side < 0;
  const prop = surface(atlas, wand ? 52 : 562, 0, wand ? 219 : 154, 400, 1, 1, 8);
  const pos = prop.geometry.attributes.position;
  prop.userData.rest.forEach(({ x, y }, i) => {
    // Rotate about the grip rather than the center of the accessory.
    pos.setXYZ(i, (x + 417 - (wand ? 210 : 631)) * UNIT, ((wand ? 804 : 832) - 560 - y) * UNIT, 0);
  });
  return prop;
}

function skinTorso(mesh, frame, cloth, hair, gown) {
  const { pelvis, shoulder, headRoll, yaw, nod, turnWeight, sway, swing } = frame;
  const position = mesh.geometry.attributes.position;
  const rollX = Math.cos(headRoll),
    rollY = Math.sin(headRoll);
  const yawX = Math.cos(yaw),
    yawZ = Math.sin(yaw);
  for (let i = 0; i < position.count; i++) {
    const { x, y } = mesh.userData.rest[i];
    const u = x * UNIT,
      v = (640 - y) * UNIT;
    const face = 1 - smooth(y, 536, 648);
    const chest = smooth(y, 622, 831);
    const hem = smooth(y, 704, 1050);
    const ends = smooth(Math.abs(x), 153, 245) * smooth(y, 505, 705) * (1 - hem);
    // Anchor the head at the neck. Facial features and hair accessories
    // share one rotation while the tips and the hem trail the movement.
    const headY = v - 0.3;
    const headX = (u * rollX - headY * rollY) * yawX + 0.245 * yawZ;
    const neckY = u * rollY + headY * rollX + 0.3 - nod;
    const flare = hem * turnWeight;
    const drape = hem * (gown ? 1 : 0.68);
    const topX = lerp(shoulder.x, pelvis.x, chest);
    const topY = lerp(shoulder.y + v, pelvis.y + (820 - y) * UNIT, chest);
    const dx = lerp(u, headX, face) + ends * hair + cloth * drape + u * 0.27 * flare;
    const dy =
      lerp(topY + 0.09 * u * sway * (1 - chest), shoulder.y + neckY, face) +
      (gown ? 0.225 : 0) * hem +
      flare * (0.13 + u * u * 0.085);
    const dz =
      lerp(shoulder.z, pelvis.z + 0.18, chest) +
      face * (0.145 - yawZ * u + nod * 0.65) -
      0.09 * u * u +
      0.2 * swing * u * (1 - face) * (1 - chest) +
      0.1 * hem;
    position.setXYZ(i, topX + dx, dy, dz);
  }
  position.needsUpdate = true;
}

export class Performer extends THREE.Group {
  constructor() {
    super();
    this.upperTex = texture();
    this.partsTex = texture();
    this.upper = surface(this.upperTex, 0, 0, 832, 1110, 36, 54, 5);
    this.add(this.upper);
    this.limbs = [-1, 1].map((side) => {
      const leg = bindLimb(
        surface(this.partsTex, side < 0 ? 210 : 417, 837, 207, 280, 10, 22, 4),
        side,
        false
      );
      const arm = bindLimb(
        surface(this.partsTex, side < 0 ? 140 : 445, 564, 250, 272, 22, 26, 7),
        side,
        true
      );
      const prop = propTexture(this.partsTex, side);
      this.add(leg, arm, prop);
      return { leg, arm, prop, shadow: footShadow(this) };
    });
    this.petTex = texture(240, 240);
    this.pet = new THREE.Mesh(
      new THREE.PlaneGeometry(1.14, 1.14),
      new THREE.MeshBasicMaterial({
        map: this.petTex,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        toneMapped: false
      })
    );
    this.pet.renderOrder = 9;
    this.petShadow = footShadow(this);
    this.add(this.pet);
    this.reflection = new THREE.Group();
    this.reflection.scale.y = -0.34;
    this.mirrors = [this.upper, ...this.limbs.flatMap((l) => [l.leg, l.arm, l.prop]), this.pet].map(
      (source) => {
        const mirror = new THREE.Mesh(source.geometry, source.material.clone());
        mirror.material.opacity = 0.078;
        mirror.material.depthTest = false;
        mirror.material.side = THREE.DoubleSide;
        mirror.renderOrder = 2;
        mirror.frustumCulled = false;
        this.reflection.add(mirror);
        return { source, mirror };
      }
    );
    this.add(this.reflection);
    this.visible = false;
  }

  dress(look, player) {
    this.look = look;
    this.player = player;
    this.walk = walks[look.walk] || walks.bounce;
    this.sole = SOLES[look.shoe] || 1082;
    this.gown = ["gown", "mermaid"].includes(look.style);
    this.limbs[0].prop.visible = look.accs.includes("wand");
    this.limbs[1].prop.visible = look.accs.includes("purse");
    this.held = [-1, 1].filter((_, i) => this.limbs[i].prop.visible);
    this.freeHand = this.limbs[1].prop.visible && !this.limbs[0].prop.visible ? -1 : 1;
    this.drawFace(look.expression, false, true);
    const c = this.petTex.image.getContext("2d");
    c.clearRect(0, 0, 240, 240);
    c.save();
    c.translate(120 - 718, 131 - 1020);
    drawPet(c, look.pet, 0, look);
    c.restore();
    this.petTex.needsUpdate = true;
    this.pet.visible = this.petShadow.visible = !!look.pet && look.pet !== "none";
    this.resetMotion();
    this.visible = true;
  }

  resetMotion() {
    this.cloth = spring();
    this.hair = spring();
    this.bag = spring();
  }

  drawFace(expression, blink, redress = false) {
    this.expression = expression;
    this.blink = blink;
    compositeDoll(this.upperTex.image, { ...this.look, expression }, blink ? 1 : 0, {
      includePet: false,
      includeFingerPaint: this.player,
      walkParts: this.partsTex.image
    });
    this.upperTex.needsUpdate = true;
    if (redress) this.partsTex.needsUpdate = true;
  }

  step(input, dt) {
    const frame = choreography({
      ...input,
      walk: this.walk,
      sole: this.sole,
      freeHand: this.freeHand,
      held: this.held
    });
    const expression = frame.mood || this.look.expression;
    if (this.expression !== expression || this.blink !== frame.blink) this.drawFace(expression, frame.blink);
    this.position.copy(frame.root);
    this.rotation.y = frame.orbit;
    const roll = Math.sin(TAU * input.turn);
    const cloth = follow(this.cloth, 0.127 * frame.sway + 0.198 * roll, 11, dt);
    const hair = follow(this.hair, 0.082 * frame.sway + 0.105 * roll - frame.tilt * 0.46, 13, dt);
    const tilt = follow(this.bag, 0.21 * frame.swing + 0.28 * roll, 8, dt);
    skinTorso(this.upper, frame, cloth, hair, this.gown);
    this.limbs.forEach(({ leg, arm, prop, shadow }, i) => {
      const { foot } = frame.legs[i];
      skinLimb(leg, frame.legs[i], false);
      skinLimb(arm, frame.arms[i], true);
      shadow.position.set(foot.x, 0.018, foot.z);
      shadow.material.opacity = 0.35 - 0.75 * foot.y;
      shadow.scale.x = 1 - 0.9 * foot.y;
      if (prop.visible) {
        const { side, handAngle, bones } = frame.arms[i];
        prop.position.copy(bones.end);
        prop.position.x += side * 0.147 * Math.cos(handAngle);
        prop.position.y += 0.147 * Math.sin(handAngle);
        prop.position.z += 0.04;
        prop.rotation.z = side * tilt;
      }
    });
    if (this.pet.visible) this.movePet(input, frame);
    for (const { source, mirror } of this.mirrors) {
      mirror.visible = source.visible;
      mirror.position.copy(source.position);
      mirror.rotation.copy(source.rotation);
      mirror.scale.copy(source.scale);
    }
    return frame;
  }

  movePet({ beats, trick, time, cheer }, { weight }) {
    const flight = smooth(trick, 0.105, 0.865);
    const arc = 4 * flight * (1 - flight);
    const flying = ["unicorn", "dragon"].includes(this.look.pet);
    const step = Math.abs(Math.sin(PI * beats));
    const hop = flying ? 0.13 + 0.08 * Math.sin(time * 4) : step * 0.128 * weight;
    const flip = ["fox", "puppy"].includes(this.look.pet);
    const x = 1.29 + 0.17 * arc;
    const compression =
      Math.sin(PI * smooth(trick, 0, 0.21)) ** 2 + Math.sin(PI * smooth(trick, 0.79, 1)) ** 2;
    const squash = 0.09 * arc - 0.18 * compression + 0.064 * step * weight;
    this.pet.scale.set(1 - squash * 0.68, 1 + squash, 1);
    this.pet.position.set(
      x,
      0.407 * (1 + squash) + hop + arc * (flying ? 1.42 : 0.93) + 0.15 * Math.abs(cheer),
      0.08
    );
    this.pet.rotation.z = flip ? -TAU * smooth(trick, 0.09, 0.93) : 0.29 * Math.sin(TAU * trick * 2);
    this.pet.rotation.z += 0.08 * Math.sin(PI * beats) * weight + 0.16 * cheer;
    this.petShadow.position.set(x, 0.018, 0.08);
    this.petShadow.material.opacity = 0.32 - 0.25 * arc;
  }
}
