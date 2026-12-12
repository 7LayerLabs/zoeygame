// The stage, action buttons and walkers all use a single simulation clock.
import * as THREE from "../vendor/three.module.js";
import { Performer } from "./performer.js?v=9";
import { STEPS as WALK_STEPS } from "./motion.js";
import { stamp } from "./prints.js?v=9";
import {
  applause,
  cameraShutter,
  sparkleChime,
  petChirp,
  startRunwayMusic,
  stopRunwayMusic,
  stepSeconds
} from "./audio.js?v=9";

const smooth = THREE.MathUtils.smoothstep;
const lerp = THREE.MathUtils.lerp;
const TAU = 2 * Math.PI;
const POSES = [
  ["wave", "👋 Wave"],
  ["heart", "🫶 Heart"],
  ["star", "🙌 Yay!"]
];
const GESTURE_SECONDS = 1.34;

export class Runway3D {
  constructor(container) {
    this.container = container;
    this.renderer = null;
    this.scene = null;
    this.camera = null;
    this.raf = null;
    this.running = false;
    this.venueGroup = null;
    this.spotCones = [];
    this.bulbMeshes = [];
    this.confetti = [];
    this.flashLights = [];
    this.stepRings = [];
    this.lightsticks = [];
    this.emoteParticles = [];
    this.bokehPoints = null;
    this.discoBall = null;
    this.performer = null;
    this.phase = "idle";
    this.simTime = 0;
    this.beats = 0;
    this.poseTime = 0;
    this.turnTime = 0;
    this.petTime = 0;
    this.emoteTime = 0;
    this.cheerTime = 0;
    this.walkTime = 0;
    this.complete = null;
    this.reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    this.speedScale = 1.0; // 0.5 for slow-mo testing
    this.cameraMode = "auto"; // "auto" | "front" | "side" | "low"
    this.onResize = this.onResize.bind(this);
  }

  init() {
    if (this.renderer) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;

    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.domElement.style.cssText =
      "position:absolute;inset:0;width:100%;height:100%;display:block;";
    this.container.prepend(this.renderer.domElement);
    this.renderer.domElement.title = "Tap a star or pet to say hello";
    this.renderer.domElement.addEventListener("click", (event) => {
      if (!this.running) return;
      const r = this.renderer.domElement.getBoundingClientRect();
      const x = event.clientX - r.left,
        y = event.clientY - r.top;
      const hits = (point, radius) => {
        const p = point.clone().project(this.camera);
        const px = ((p.x + 1) * r.width) / 2,
          py = ((1 - p.y) * r.height) / 2;
        const depth = -point.applyMatrix4(this.camera.matrixWorldInverse).z;
        const size = (radius * r.height * this.camera.projectionMatrix.elements[5]) / (2 * depth);
        return Math.hypot(px - x, py - y) < Math.max(32, size);
      };
      const actor = this.performer;
      if (actor.pet.visible && hits(actor.pet.getWorldPosition(new THREE.Vector3()), 0.52)) {
        this.onTap?.("pet");
      } else if ([2.82, 1.42].some((h) => hits(actor.localToWorld(new THREE.Vector3(0, h, 0.19)), 0.96))) {
        this.onTap?.("wave");
      }
    });

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0x1f0e3a, 0.02);

    this.camera = new THREE.PerspectiveCamera(42, w / h, 0.1, 120);
    this.camera.position.set(0, 2.7, 11.4);
    this.camera.lookAt(0, 2.1, 0);

    // Lighting
    this.ambient = new THREE.AmbientLight(0xffe6f7, 0.92);
    this.scene.add(this.ambient);

    this.keyLight = new THREE.SpotLight(0xfff5e6, 75, 42, Math.PI / 4, 0.45, 1.3);
    this.keyLight.position.set(0, 12, 6);
    this.scene.add(this.keyLight);
    this.scene.add(this.keyLight.target);

    this.rimL = new THREE.PointLight(0xff4d94, 24, 24);
    this.rimL.position.set(-5.5, 5, -3);
    this.scene.add(this.rimL);

    this.rimR = new THREE.PointLight(0x4cc9f0, 24, 24);
    this.rimR.position.set(5.5, 5, -3);
    this.scene.add(this.rimR);

    for (let i = 0; i < 4; i++) {
      const fl = new THREE.PointLight(0xffffff, 0, 16);
      fl.position.set(i < 2 ? -5.8 : 5.8, 1.8 + (i % 2) * 1.1, 2 + (i % 2) * 3.5);
      this.scene.add(fl);
      this.flashLights.push(fl);
    }

    this.performer = new Performer();
    this.scene.add(this.performer);

    // Pool of glowing catwalk footstep sparkle rings spawned whenever a shoe plants!
    const ringGeo = new THREE.RingGeometry(0.18, 0.34, 24);
    for (let i = 0; i < 8; i++) {
      const rMat = new THREE.MeshBasicMaterial({
        color: 0xfff3b0,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide
      });
      const rMesh = new THREE.Mesh(ringGeo, rMat);
      rMesh.rotation.x = -Math.PI / 2;
      rMesh.visible = false;
      this.scene.add(rMesh);
      this.stepRings.push({ mesh: rMesh, mat: rMat, age: 99 });
    }

    // 3D Confetti pool
    const confColors = [0xff2d95, 0xffd60a, 0x4cc9f0, 0x8fe388, 0xc77dff, 0xff7f50];
    const confGeo = new THREE.PlaneGeometry(0.18, 0.28);
    for (let i = 0; i < 110; i++) {
      const m = new THREE.Mesh(
        confGeo,
        new THREE.MeshBasicMaterial({ color: confColors[i % confColors.length], side: THREE.DoubleSide })
      );
      m.visible = false;
      this.scene.add(m);
      this.confetti.push({
        mesh: m,
        vx: 0,
        vy: 0,
        vz: 0,
        rx: (Math.random() - 0.5) * 0.14,
        ry: (Math.random() - 0.5) * 0.14
      });
    }

    // 3D Emote Particle Pool (floating hearts & golden stars when player taps Pose buttons!)
    const makeEmoteTex = (emoji) => {
      const ec = document.createElement("canvas");
      ec.width = 96;
      ec.height = 96;
      const ectx = ec.getContext("2d");
      ectx.font = "72px serif";
      ectx.textAlign = "center";
      ectx.textBaseline = "middle";
      ectx.fillText(emoji, 48, 52);
      const t = new THREE.CanvasTexture(ec);
      t.colorSpace = THREE.SRGBColorSpace;
      return t;
    };
    this.heartTex = makeEmoteTex("💖");
    this.starTex = makeEmoteTex("⭐");
    this.heart = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.heartTex,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        toneMapped: false
      })
    );
    this.heart.renderOrder = 10;
    this.heart.visible = false;
    this.performer.add(this.heart);
    for (let i = 0; i < 24; i++) {
      const sp = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: this.heartTex, transparent: true, opacity: 0 })
      );
      sp.visible = false;
      this.scene.add(sp);
      this.emoteParticles.push({ sprite: sp, vx: 0, vy: 0, vz: 0, age: 99 });
    }

    // A single draw call for all the softly glowing background specks.
    const bPos = [];
    for (let i = 0; i < 220; i++) {
      bPos.push((Math.random() - 0.5) * 22, Math.random() * 9, -14 + Math.random() * 16);
    }
    const bGeo = new THREE.BufferGeometry();
    bGeo.setAttribute("position", new THREE.Float32BufferAttribute(bPos, 3));
    const dot = document.createElement("canvas");
    dot.width = dot.height = 48;
    const gc = dot.getContext("2d");
    const falloff = gc.createRadialGradient(24, 24, 0, 24, 24, 24);
    falloff.addColorStop(0, "#fff");
    falloff.addColorStop(0.28, "#fff9");
    falloff.addColorStop(1, "#fff0");
    gc.fillStyle = falloff;
    gc.fillRect(0, 0, 48, 48);
    this.bokehPoints = new THREE.Points(
      bGeo,
      new THREE.PointsMaterial({
        map: new THREE.CanvasTexture(dot),
        color: 0xfff0da,
        size: 0.24,
        transparent: true,
        opacity: 0.75,
        depthWrite: false
      })
    );
    this.scene.add(this.bokehPoints);

    window.addEventListener("resize", this.onResize);
  }

  onResize() {
    if (!this.renderer || !this.camera) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    const top = document.getElementById("hypeWrap").getBoundingClientRect().bottom;
    const bottom = document.getElementById("runwayControls").getBoundingClientRect().top;
    this.safeFraction = THREE.MathUtils.clamp((bottom - top - 20) / h, 0.34, 0.94);
    this.centerOffset = (top + bottom - h) / (2 * h);
  }

  setPaused(paused) {
    this.paused = paused;
  }

  setSpeed(scale) {
    this.speedScale = scale;
  }
  setCameraMode(mode) {
    this.cameraMode = mode;
  }

  spawnStepRing(worldX, worldZ) {
    const slot = this.stepRings.find((r) => r.age > 0.65) || this.stepRings[0];
    slot.age = 0;
    slot.mesh.visible = true;
    slot.mesh.position.set(worldX, 0.025, worldZ);
    slot.mesh.scale.setScalar(0.5);
    slot.mat.opacity = 0.85;
  }

  buildVenue(venueId) {
    this.init();
    if (this.venueGroup && this.venueId === venueId) {
      this.onResize();
      return;
    }
    if (this.venueGroup) {
      const old = new Set();
      this.venueGroup.traverse((node) => {
        if (node.geometry) old.add(node.geometry);
        if (node.material) old.add(node.material);
      });
      old.forEach((resource) => resource.dispose());
      this.scene.remove(this.venueGroup);
    }
    this.venueId = venueId;
    this.onResize();

    this.venueGroup = new THREE.Group();
    this.spotCones = [];
    this.bulbMeshes = [];
    this.lightsticks = [];
    this.discoBall = null;

    const palettes = {
      mall: { sky: 0x3b2260, catwalk: 0xff6da8, trim: 0x8ecae6, floor: 0x2a1847, spot: 0xfff0cc },
      city: { sky: 0x1d1a4c, catwalk: 0xff5fa2, trim: 0xffd166, floor: 0x1d123b, spot: 0xffe8b0 },
      tv: { sky: 0x180036, catwalk: 0x7209b7, trim: 0x4cc9f0, floor: 0x0e0022, spot: 0x72efdd },
      ny: { sky: 0x0a0d2a, catwalk: 0xf72585, trim: 0xffd60a, floor: 0x08071c, spot: 0xfff3b0 },
      paris: { sky: 0x120b2e, catwalk: 0xff2d95, trim: 0xffd60a, floor: 0x100824, spot: 0xffe49e }
    };
    const pal = palettes[venueId] || palettes.mall;
    this.scene.background?.dispose();
    const backdrop = document.createElement("canvas");
    backdrop.width = 8;
    backdrop.height = 512;
    const sky = backdrop.getContext("2d");
    const glow = sky.createLinearGradient(0, 0, 0, 512);
    glow.addColorStop(0, "#140c31");
    glow.addColorStop(0.33, "#" + pal.sky.toString(16).padStart(6, "0"));
    glow.addColorStop(0.56, venueId === "tv" ? "#6058ed" : "#b64e99");
    glow.addColorStop(1, "#241542");
    sky.fillStyle = glow;
    sky.fillRect(0, 0, 8, 512);
    this.scene.background = new THREE.CanvasTexture(backdrop);
    this.scene.background.colorSpace = THREE.SRGBColorSpace;
    this.backstage = new THREE.Group();
    this.audience = [new THREE.Group(), new THREE.Group()];
    this.venueGroup.add(this.backstage, ...this.audience);
    this.scene.fog.color.setHex(pal.sky);

    // Arena floor
    const arenaFloor = new THREE.Mesh(
      new THREE.PlaneGeometry(80, 80),
      new THREE.MeshStandardMaterial({ color: pal.floor, roughness: 0.45, metalness: 0.25 })
    );
    arenaFloor.rotation.x = -Math.PI / 2;
    arenaFloor.position.y = -0.36;
    this.venueGroup.add(arenaFloor);

    // Glossy Catwalk Deck — top surface sits at EXACTLY y = 0.0!
    const deck = new THREE.Mesh(
      new THREE.BoxGeometry(4.4, 0.36, 22),
      new THREE.MeshStandardMaterial({
        color: pal.catwalk,
        roughness: 0.16,
        metalness: 0.35,
        emissive: pal.catwalk,
        emissiveIntensity: 0.18
      })
    );
    deck.position.set(0, -0.18, -2);
    this.venueGroup.add(deck);

    // Runway Center-Line & Subtle Glossy Tile Lines (gives clear visual motion feedback as Zoey walks!)
    const lineMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.22 });
    for (let z = -12; z <= 8; z += 1.5) {
      const bar = new THREE.Mesh(new THREE.PlaneGeometry(4.1, 0.07), lineMat);
      bar.rotation.x = -Math.PI / 2;
      bar.position.set(0, 0.004, z);
      this.venueGroup.add(bar);
    }

    // Glowing runway edge strips & animated chase bulbs
    const trimMat = new THREE.MeshStandardMaterial({
      color: pal.trim,
      emissive: pal.trim,
      emissiveIntensity: 0.75,
      roughness: 0.2
    });
    for (const side of [-2.26, 2.26]) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.4, 22.1), trimMat);
      strip.position.set(side, -0.16, -2);
      this.venueGroup.add(strip);
      for (let z = -12; z <= 8; z += 1.4) {
        const bulbMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
        const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 10), bulbMat);
        bulb.position.set(side, 0.08, z);
        this.venueGroup.add(bulb);
        this.bulbMeshes.push({ mesh: bulb, mat: bulbMat, idx: z + 12 });
      }
    }

    // A stepped proscenium, velvet folds and a ring of warm marquee bulbs.
    const halo = new THREE.MeshBasicMaterial({ color: 0xffe9a3, toneMapped: false });
    const metal = new THREE.MeshStandardMaterial({
      color: 0xffb449,
      roughness: 0.26,
      metalness: 0.28,
      emissive: 0xf58937,
      emissiveIntensity: 0.52
    });
    for (const [r, tube, material] of [
      [4.0, 0.27, metal],
      [3.71, 0.042, halo],
      [4.31, 0.052, halo],
      [4.92, 0.046, trimMat]
    ]) {
      const arch = new THREE.Mesh(new THREE.TorusGeometry(r, tube, 12, 64, Math.PI), material);
      arch.position.set(0, 1.28, -10.15);
      this.backstage.add(arch);
    }
    const lamps = new THREE.InstancedMesh(new THREE.SphereGeometry(0.084, 10, 8), halo, 37);
    for (let i = 0; i <= 36; i++) {
      const a = (i * Math.PI) / 36;
      lamps.setMatrixAt(
        i,
        new THREE.Matrix4().makeTranslation(4 * Math.cos(a), 1.28 + 4 * Math.sin(a), -9.89)
      );
    }
    this.backstage.add(lamps);
    const velvet = new THREE.MeshStandardMaterial({
      color: venueId === "tv" ? 0x5244aa : 0x961347,
      roughness: 0.78,
      emissive: 0x460533,
      emissiveIntensity: 0.44
    });
    for (const side of [-1, 1]) {
      for (let j = 0; j < 10; j++) {
        const fold = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.44, 13, 16), velvet);
        fold.position.set(side * (3.85 + j * 0.82), 5.94, -10.9 - (j % 2) * 0.2);
        this.backstage.add(fold);
      }
      const ankle = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.31, 1.5, 12), metal);
      ankle.position.set(side * 4, 0.55, -10.15);
      this.backstage.add(ankle);
    }

    // Sweeping Volumetric Spotlight Cones
    const coneGeo = new THREE.ConeGeometry(2.4, 14, 24, 1, true);
    coneGeo.translate(0, -7, 0);
    for (let i = 0; i < 4; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? pal.spot : pal.trim,
        transparent: true,
        opacity: 0.13,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending
      });
      const cone = new THREE.Mesh(coneGeo, mat);
      cone.position.set((i - 1.5) * 4.2, 11.5, -5 - (i % 2) * 4);
      this.venueGroup.add(cone);
      this.spotCones.push({ mesh: cone, baseZ: (i - 1.5) * 0.24, speed: 0.9 + i * 0.25 });
    }

    // Audience silhouettes & lightsticks
    const audMat = new THREE.MeshStandardMaterial({ color: 0x130824, roughness: 0.9 });
    const stickColors = [0xff2d95, 0xffd60a, 0x4cc9f0, 0x8fe388, 0xc77dff];
    for (const side of [-1, 1]) {
      for (let row = 0; row < 2; row++) {
        for (let z = -9; z <= 7; z += 1.45) {
          const x = side * (3.6 + row * 1.35 + Math.sin(z * 3.1) * 0.2);
          const head = new THREE.Mesh(new THREE.SphereGeometry(0.32, 10, 10), audMat);
          head.position.set(x, 1.05 + row * 0.35, z);
          const body = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.38, 1.1, 8), audMat);
          body.position.set(x, 0.3 + row * 0.35, z);
          this.audience[side < 0 ? 0 : 1].add(head, body);
          if ((Math.abs(Math.round(z)) + row) % 3 === 0) {
            const stick = new THREE.Mesh(
              new THREE.SphereGeometry(0.11, 8, 8),
              new THREE.MeshBasicMaterial({
                color: stickColors[Math.abs(Math.round(z * 2)) % stickColors.length]
              })
            );
            const baseX = x - side * 0.25,
              baseY = 1.6 + row * 0.35;
            stick.position.set(baseX, baseY, z);
            this.audience[side < 0 ? 0 : 1].add(stick);
            this.lightsticks.push({ mesh: stick, baseX, baseY, phase: z * 0.9 + row });
          }
        }
      }
    }

    // Iconic 3D Venue Landmarks
    if (venueId === "paris") {
      const tower = new THREE.Group();
      const tMat = new THREE.MeshStandardMaterial({
        color: 0xffd60a,
        emissive: 0xff9505,
        emissiveIntensity: 0.45,
        metalness: 0.7,
        roughness: 0.3
      });
      const legGeo = new THREE.CylinderGeometry(0.18, 0.48, 7, 6);
      for (const [lx, lz, rz, rx] of [
        [-1.6, -1.6, -0.22, 0.22],
        [1.6, -1.6, 0.22, 0.22],
        [-1.6, 1.6, -0.22, -0.22],
        [1.6, 1.6, 0.22, -0.22]
      ]) {
        const leg = new THREE.Mesh(legGeo, tMat);
        leg.position.set(lx, 3.2, lz);
        leg.rotation.set(rx, 0, rz);
        tower.add(leg);
      }
      const mid = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 1.5, 6.5, 4), tMat);
      mid.position.y = 8.8;
      mid.rotation.y = Math.PI / 4;
      const spire = new THREE.Mesh(new THREE.ConeGeometry(0.45, 5.5, 4), tMat);
      spire.position.y = 14.5;
      spire.rotation.y = Math.PI / 4;
      const beacon = new THREE.Mesh(
        new THREE.SphereGeometry(0.32, 12, 12),
        new THREE.MeshBasicMaterial({ color: 0xffffff })
      );
      beacon.position.y = 17.3;
      tower.add(mid, spire, beacon);
      tower.position.set(0, -0.3, -22);
      this.backstage.add(tower);
    } else if (venueId === "ny" || venueId === "city") {
      const bMat = new THREE.MeshStandardMaterial({ color: 0x161b40, roughness: 0.5, metalness: 0.4 });
      const winMat = new THREE.MeshBasicMaterial({ color: 0xffd60a });
      for (let i = -8; i <= 8; i++) {
        const h = 5 + (Math.abs(i * 17) % 9) * 1.15;
        const w = 1.6 + (Math.abs(i) % 3) * 0.4;
        const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, 2.2), bMat);
        b.position.set(i * 2.25, h / 2 - 0.3, -22 - (Math.abs(i) % 3) * 2.5);
        this.backstage.add(b);
        for (let wy = 1.2; wy < h - 0.8; wy += 1.1) {
          const win = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.65, 0.22), winMat);
          win.position.set(b.position.x, wy, b.position.z + 1.12);
          this.backstage.add(win);
        }
      }
    } else if (venueId === "tv") {
      this.discoBall = new THREE.Mesh(
        new THREE.IcosahedronGeometry(1.55, 2),
        new THREE.MeshStandardMaterial({
          color: 0xe9ecef,
          metalness: 0.95,
          roughness: 0.12,
          flatShading: true
        })
      );
      this.discoBall.position.set(0, 8.6, -4.5);
      this.venueGroup.add(this.discoBall);
      for (let r = 0; r < 3; r++) {
        const ring = new THREE.Mesh(
          new THREE.TorusGeometry(5.5 + r * 1.8, 0.12, 12, 48),
          new THREE.MeshBasicMaterial({ color: [0xff2d95, 0x4cc9f0, 0xffd60a][r] })
        );
        ring.position.set(0, 4.5, -14 - r * 2);
        this.backstage.add(ring);
      }
    } else {
      const colMat = new THREE.MeshStandardMaterial({ color: 0xf7e1ff, roughness: 0.3 });
      for (const sx of [-6.5, 6.5]) {
        for (const sz of [-8, -2, 4]) {
          const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 11, 16), colMat);
          pillar.position.set(sx, 5, sz);
          this.audience[sx < 0 ? 0 : 1].add(pillar);
        }
      }
    }

    // Continuous balcony and marquee lights complete the reverse angle.
    const railMat = new THREE.MeshBasicMaterial({ color: pal.trim, toneMapped: false });
    for (const y of [1.8, 2.1, 5.7]) {
      const rail = new THREE.Mesh(new THREE.TorusGeometry(18, 0.04, 6, 96), railMat);
      rail.rotation.x = Math.PI / 2;
      rail.position.y = y;
      this.venueGroup.add(rail);
    }
    const balcony = new THREE.InstancedMesh(new THREE.SphereGeometry(0.11, 6, 6), halo, 256);
    for (let i = 0; i < 256; i++) {
      const a = (i * TAU) / 128;
      balcony.setMatrixAt(
        i,
        new THREE.Matrix4().makeTranslation(17.7 * Math.cos(a), i < 128 ? 2.5 : 5.25, 17.7 * Math.sin(a))
      );
    }
    this.venueGroup.add(balcony);
    const starPos = [];
    for (let i = 0; i < 220; i++) {
      starPos.push((Math.random() - 0.5) * 60, 4 + Math.random() * 24, -10 - Math.random() * 35);
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute("position", new THREE.Float32BufferAttribute(starPos, 3));
    this.venueGroup.add(new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xfff3b0, size: 0.22 })));

    this.scene.add(this.venueGroup);
  }

  burstConfetti() {
    const z = this.performer.position.z;
    for (const c of this.confetti) {
      c.mesh.visible = true;
      c.mesh.position.set((Math.random() - 0.5) * 10, 4.5 + Math.random() * 4, z - 0.9 - Math.random() * 3);
      c.vx = (Math.random() - 0.5) * 1.8;
      c.vy = -(1.9 + Math.random() * 2.1);
      c.vz = -0.14;
    }
    if (this.printTex) this.emit(this.printTex, true);
  }

  triggerFlash() {
    const fl = this.flashLights[Math.floor(Math.random() * this.flashLights.length)];
    if (fl) fl.intensity = 60;
    cameraShutter();
  }

  setPerformerLook(look, isPlayer = true) {
    this.performer.dress(look, isPlayer);
    this.resetActions();
    this.printTex?.dispose();
    this.printTex = null;
    if (look.sketch) {
      this.printTex = new THREE.CanvasTexture(stamp(look.sketch));
      this.printTex.colorSpace = THREE.SRGBColorSpace;
    }
    for (const c of this.confetti) c.mesh.visible = false;
    for (const p of this.emoteParticles) p.sprite.visible = false;
    for (const r of this.stepRings) r.mesh.visible = false;
    document.getElementById("posePetBtn").hidden = !this.performer.pet.visible;
    this.onResize();
  }

  resetActions() {
    this.petTime = this.emoteTime = this.turnTime = this.cheerTime = this.walkTime = 0;
    this.emoteKind = this.nextEmote = null;
    this.cheerSide = 1;
    this.poseIndex = 0;
    document.getElementById("posePeaceBtn").textContent = POSES[0][1];
  }

  cheer(side) {
    if (!this.running || this.cheerTime > 0.16) return;
    this.cheerSide = side;
    this.cheerTime = 1.12;
  }

  emit(tex, rain = false) {
    const z = this.performer.position.z;
    const count = rain ? 24 : 12;
    for (let i = 0; i < count; i++) {
      const p = this.emoteParticles[i];
      p.age = 0;
      p.rain = rain;
      p.sprite.material.map = tex;
      p.sprite.material.opacity = 1;
      p.sprite.material.toneMapped = false;
      p.sprite.visible = true;
      const side = i % 2 ? 1 : -1;
      p.sprite.scale.setScalar(rain ? 0.5 + Math.random() * 0.38 : 0.23 + Math.random() * 0.29);
      p.sprite.position.set(
        side * (rain ? 1.05 + Math.random() * 2.4 : 0.32),
        rain ? 4.2 + Math.random() * 3 : 2.6,
        z - 0.48
      );
      p.vx = side * (rain ? 0.05 : 0.9 + Math.random() * 1.2);
      p.vy = rain ? -1.9 - Math.random() : 0.9 + Math.random() * 1.6;
      p.vz = rain ? -0.22 : 0.1;
    }
  }

  triggerEmote(kind) {
    if (!this.running || (kind === "twirl" && this.turnTime > 0)) return false;
    if (kind === "twirl") {
      this.turnTime = 1.65;
      this.burstConfetti();
      applause(0.8);
    } else if (kind === "pet") {
      if (!this.performer.pet.visible || this.petTime > 0) return false;
      this.petTime = 1.05;
      petChirp();
      this.emit(this.printTex || this.heartTex);
    } else {
      if (kind === "peace") {
        kind = POSES[this.poseIndex][0];
        this.poseIndex = (this.poseIndex + 1) % POSES.length;
        document.getElementById("posePeaceBtn").textContent = POSES[this.poseIndex][1];
      }
      // Finish the current reach before lifting the other arm.
      if (this.emoteTime > 0) this.nextEmote = kind;
      else this.beginGesture(kind);
    }
    return true;
  }

  beginGesture(kind) {
    this.emoteTime = GESTURE_SECONDS;
    this.emoteKind = kind;
    this.nextEmote = null;
    if (kind !== "kiss") this.emit(kind === "heart" ? this.heartTex : this.starTex);
    sparkleChime();
  }

  startLoop() {
    if (this.running) return;
    this.running = true;
    let last = performance.now();
    const loop = (now) => {
      if (!this.running) return;
      // Elapsed simulation time also governs phase changes and pose duration.
      // A slow-motion toggle never restarts an action or jumps ahead.
      const dt = THREE.MathUtils.clamp((now - last) / 1000, 0, 0.15) * this.speedScale;
      last = now;
      if (this.paused) {
        this.raf = requestAnimationFrame(loop);
        return;
      }
      this.simTime += dt;
      this.update(dt);
      this.renderer.render(this.scene, this.camera);
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }

  stopLoop() {
    this.running = this.paused = false;
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = null;
    this.complete?.(false);
    this.complete = null;
    this.phase = "idle";
    stopRunwayMusic();
  }

  applyCamera(z, travel, portrait, turn, dt) {
    const mode = this.cameraMode;
    const motion = !this.reduceMotion.matches;
    const automatic = mode === "auto" && motion;
    const full = Math.max(4.28 / this.safeFraction, 3.85 / this.camera.aspect);
    const close = Math.max(2.04 / this.safeFraction, 2.44 / this.camera.aspect);
    const targetAngle =
      mode === "side" ? 0.54 : mode === "low" ? -0.16 : automatic ? 0.23 * (1 - travel) - 0.09 * travel : 0;
    const response = 1 - Math.exp(-6.5 * dt);
    this.azimuth = lerp(this.azimuth ?? targetAngle, targetAngle, response);
    this.detail = lerp(this.detail ?? 0, automatic ? portrait : 0, response);
    this.height = lerp(this.height ?? 2.18, mode === "low" ? 1.08 : 2.18, response);
    const orbit = this.performer.rotation.y;
    const a = this.azimuth + orbit;
    const targetY = lerp(1.98, 2.79, this.detail);
    const shot = lerp(full * (automatic ? 1 + 0.38 * (1 - travel) : 1), close, this.detail);
    const distance = shot / (2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2))) + 0.25;
    const cameraY = lerp(this.height, 2.83, this.detail) + (motion ? 0.75 * Math.sin(Math.PI * turn) : 0);
    const x = this.performer.position.x;
    this.camera.position.set(x + Math.sin(a) * distance, cameraY, z + Math.cos(a) * distance);
    this.camera.lookAt(x, targetY + this.centerOffset * shot, z);
    // The orbit runs outside the audience rows. Cull the near side as the
    // camera passes through it, leaving the opposite grandstand in shot.
    this.backstage.visible = this.camera.position.z > z - 3;
    this.audience[0].visible = this.camera.position.x > -3.1;
    this.audience[1].visible = this.camera.position.x < 3.1;
  }

  update(dt) {
    const t = this.simTime;
    for (const b of this.bulbMeshes) {
      const wave = 0.5 + 0.5 * Math.sin(t * 7 - b.idx * 0.7);
      b.mat.color.setHSL(0.9 + wave * 0.08, 0.9, 0.55 + wave * 0.42);
    }
    for (const s of this.spotCones) {
      s.mesh.rotation.z = s.baseZ + Math.sin(t * s.speed) * 0.32;
      s.mesh.rotation.x = Math.cos(t * s.speed * 0.7) * 0.14;
    }
    if (this.discoBall) this.discoBall.rotation.y = t * 0.9;

    for (const fl of this.flashLights) {
      if (fl.intensity > 0.1) fl.intensity *= Math.exp(-12 * dt);
      else fl.intensity = 0;
    }

    // Animate catwalk footstep sparkle rings
    for (const r of this.stepRings) {
      if (!r.mesh.visible) continue;
      r.age += dt;
      const prog = r.age / 0.6;
      if (prog >= 1) {
        r.mesh.visible = false;
        continue;
      }
      r.mesh.scale.setScalar(0.55 + prog * 1.45);
      r.mat.opacity = (1 - prog) * 0.85;
    }

    for (const c of this.confetti) {
      if (!c.mesh.visible) continue;
      c.mesh.position.x += dt * (c.vx + Math.sin(t * 3 + c.mesh.position.y) * 0.62);
      c.mesh.position.y += c.vy * dt;
      c.mesh.position.z += c.vz * dt;
      c.mesh.rotation.x += c.rx * dt * 52;
      c.mesh.rotation.y += c.ry * dt * 52;
      if (c.mesh.position.y < -0.5) c.mesh.visible = false;
    }

    // Waving audience lightsticks synced to the beat!
    for (const ls of this.lightsticks) {
      ls.mesh.position.x = ls.baseX + Math.sin(t * 6.5 + ls.phase) * 0.16;
      ls.mesh.position.y = ls.baseY + Math.abs(Math.sin(t * 6.5 + ls.phase)) * 0.18;
    }

    // Drifting ambient fairy-dust bokeh
    if (this.bokehPoints) {
      this.bokehPoints.position.y = Math.sin(t * 0.7) * 0.4;
      this.bokehPoints.rotation.y = t * 0.03;
    }

    // Floating 3D Hearts / Stars from interactive Pose buttons!
    for (const ep of this.emoteParticles) {
      if (!ep.sprite.visible) continue;
      ep.age += dt;
      const life = ep.rain ? 3.1 : 1.35;
      if (ep.age >= life) {
        ep.sprite.visible = false;
        continue;
      }
      ep.sprite.position.x += ep.vx * dt;
      ep.sprite.position.y += ep.vy * dt;
      ep.sprite.position.z += ep.vz * dt;
      ep.sprite.material.rotation = Math.sin(ep.age * 5) * 0.24;
      ep.sprite.material.opacity = Math.min(1, 3 * (1 - ep.age / life));
    }

    this.walkTime += dt;
    this.turnTime = Math.max(0, this.turnTime - dt);
    this.petTime = Math.max(0, this.petTime - dt);
    this.cheerTime = Math.max(0, this.cheerTime - dt);
    const previous = this.emoteTime;
    this.emoteTime = Math.max(0, this.emoteTime - dt);
    const release = 0.56 * GESTURE_SECONDS;
    if (this.emoteKind === "kiss" && previous > release && this.emoteTime <= release)
      this.emit(this.heartTex);
    if (!this.emoteTime && this.nextEmote) this.beginGesture(this.nextEmote);
    const turn = this.turnTime > 0 ? 1 - this.turnTime / 1.65 : 0;
    const trick = this.petTime > 0 ? 1 - this.petTime / 1.05 : 0;
    const progress = this.emoteTime ? 1 - this.emoteTime / GESTURE_SECONDS : 0;
    const cheer = this.cheerSide * Math.sin((Math.PI * this.cheerTime) / 1.12) ** 2;
    const performer = this.performer;
    const beats = this.beats;
    if (!this.turnTime) {
      if (this.phase === "enter") {
        this.beats = Math.min(WALK_STEPS, beats + dt / stepSeconds());
        if (this.beats >= WALK_STEPS) {
          this.phase = "pose";
          this.onPose?.();
          this.burstConfetti();
          this.triggerFlash();
          applause(1.2);
        }
      } else if (this.phase === "pose") {
        this.poseTime += dt;
        if (this.poseTime >= 1.6 && this.poseTime - dt < 1.6) this.triggerFlash();
      }
    }
    const travel = this.beats / WALK_STEPS;
    const portrait =
      smooth(this.poseTime, 0.44, 1.35) *
      (1 - smooth(this.poseTime, 1.8, 2.48)) *
      (this.turnTime || this.petTime || this.emoteTime ? 0 : 1);
    const frame = performer.step(
      {
        beats: this.beats,
        turn,
        poseTime: this.poseTime,
        gesture: this.emoteKind,
        progress,
        trick,
        cheer,
        time: this.walkTime,
        reduced: this.reduceMotion.matches
      },
      dt
    );
    this.heart.visible = this.emoteKind === "heart" && progress > 0.15 && progress < 0.82;
    if (this.heart.visible) {
      const size = smooth(progress, 0.15, 0.29) * (1 - smooth(progress, 0.66, 0.82));
      const pulse = this.reduceMotion.matches ? 0 : 0.04 * Math.cos(progress * TAU * 4);
      this.heart.scale.setScalar((0.44 + pulse) * size);
      this.heart.position.copy(frame.shoulder).addScaledVector(this.camera.up, -0.035);
      this.heart.position.z += 0.51;
    }
    this.applyCamera(frame.root.z, travel, portrait, turn, dt);
    this.keyLight.target.position.set(frame.root.x, 2, frame.root.z);

    if (Math.floor(beats) !== Math.floor(this.beats)) {
      const foot = frame.legs[Math.floor(this.beats) % 2].foot;
      this.spawnStepRing(foot.x, frame.root.z + foot.z);
      if ([2, 6, 9].includes(Math.floor(this.beats))) this.triggerFlash();
    }
    // Finish on the hero shot. Wait for an in-flight action, never for an
    // unrelated wall-clock timeout left behind by a previous show.
    if (this.poseTime >= 3.15 && !this.turnTime && !this.petTime && !this.emoteTime) {
      if (this.repeat) {
        this.beginWalk();
      } else {
        this.phase = "done";
        this.complete?.(true);
        this.complete = null;
      }
    }
  }

  beginWalk() {
    this.resetActions();
    this.performer.resetMotion();
    this.beats = 0;
    this.poseTime = 0;
    this.phase = "enter";
    this.detail = 0;
  }

  startLoopWalk(look) {
    this.complete?.(false);
    this.complete = null;
    this.onPose = null;
    this.repeat = true;
    this.setPerformerLook(look);
    this.beginWalk();
    this.startLoop();
  }

  walkPerformer(look, isPlayer, onPose) {
    this.complete?.(false);
    this.repeat = false;
    this.onPose = onPose;
    this.setPerformerLook(look, isPlayer);
    this.beginWalk();
    startRunwayMusic();
    this.startLoop();
    return new Promise((resolve) => {
      this.complete = resolve;
    });
  }
}
