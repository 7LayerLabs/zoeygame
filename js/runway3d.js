// Zoey's Runway v3.1 — Grounded Three.js 3D Runway + Articulated Catwalk Walk Cycle
// Feet stay planted on the catwalk floor (exact shoe-sole alignment at pixel y=1092),
// alternating articulated left/right leg strides, hip sway, secondary head/hair bounce,
// footstep sparkle rings on the catwalk, dual contact shadows, and interactive preview controls!

import * as THREE from "../vendor/three.module.js";
import { DOLL_W, DOLL_H, compositeDoll } from "./dollEngine.js";
import { drawPet } from "./pets.js";
import { stepWasmPhysics, triggerPhysicsJolt } from "./wasmBridge.js";
import { applause, cameraShutter, sparkleChime, startRunwayMusic, stopRunwayMusic } from "./audio.js?v=5";

// Exact measured pixel Y of shoe soles on 832x1248 canvas (body.png y1=1082, shoes y1=1084..1097)
const FOOT_SOLE_Y = 1094;
const LEG_SPLIT_Y = 890;   // knee/upper-thigh seam where legs emerge cleanly
const NECK_Y = 588;        // neck pivot for secondary head stabilization
const CENTER_X = 417;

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
    this.emoteTimer = 0;
    this.emoteKind = null;

    // Two canvases: static composited source look + live 60fps articulated animated walk frame!
    this.sourceCanvas = document.createElement("canvas");
    this.sourceCanvas.width = DOLL_W;
    this.sourceCanvas.height = DOLL_H;
    this.animCanvas = document.createElement("canvas");
    this.animCanvas.width = DOLL_W;
    this.animCanvas.height = DOLL_H;
    this.animCtx = this.animCanvas.getContext("2d");

    this.currentLook = null;
    this.isLongGown = false;

    this.performerGroup = null;
    this.performerMesh = null;
    this.reflMesh = null;
    this.performerTex = null;
    this.leftShadow = null;
    this.rightShadow = null;

    // Animation & test-preview controls
    this.phase = "idle"; // "enter" | "pose" | "exit" | "loop" | "idle"
    this.phaseStart = 0;
    this.phaseDur = 3600;
    this.lastFrameTime = 0;
    this.simTime = 0;
    this.walkCycle = 0;
    this.lastStepSign = 1;
    this.speedScale = 1.0;     // 0.5 for slow-mo testing
    this.cameraMode = "auto";  // "auto" | "front" | "side" | "low"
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
    this.renderer.domElement.style.cssText = "position:absolute;inset:0;width:100%;height:100%;display:block;";
    this.container.prepend(this.renderer.domElement);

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

    // Performer Group — GROUNDED so pixel y = FOOT_SOLE_Y sits at EXACTLY y = 0.0 on the catwalk!
    this.performerGroup = new THREE.Group();
    this.performerTex = new THREE.CanvasTexture(this.animCanvas);
    this.performerTex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.MeshBasicMaterial({
      map: this.performerTex,
      transparent: true,
      side: THREE.DoubleSide,
      alphaTest: 0.04
    });

    const aspect = DOLL_W / DOLL_H;
    const planeH = 4.95;
    const planeW = planeH * aspect;
    // Empty transparent margin below shoe soles in world units:
    const bottomPadRatio = (DOLL_H - FOOT_SOLE_Y) / DOLL_H; // ~0.1234
    const footOffsetY = planeH * (0.5 - bottomPadRatio);     // puts pixel y=FOOT_SOLE_Y right at world y=0!

    const dollGeo = new THREE.PlaneGeometry(planeW, planeH);
    this.performerMesh = new THREE.Mesh(dollGeo, mat);
    this.performerMesh.position.y = footOffsetY;
    this.performerGroup.add(this.performerMesh);

    // Glossy catwalk reflection mirrored right at the shoe soles (world y=0)!
    const reflMat = new THREE.MeshBasicMaterial({
      map: this.performerTex,
      transparent: true,
      opacity: 0.24,
      side: THREE.DoubleSide,
      alphaTest: 0.04
    });
    this.reflMesh = new THREE.Mesh(dollGeo, reflMat);
    this.reflMesh.scale.y = -0.52;
    this.reflMesh.position.y = -footOffsetY * 0.52;
    this.performerGroup.add(this.reflMesh);

    // Dual grounded foot contact shadows directly beneath Left & Right shoes on y = 0.014!
    const footShadowGeo = new THREE.CircleGeometry(0.46, 24);
    this.leftShadowMat = new THREE.MeshBasicMaterial({ color: 0x160726, transparent: true, opacity: 0.44 });
    this.rightShadowMat = new THREE.MeshBasicMaterial({ color: 0x160726, transparent: true, opacity: 0.44 });
    this.leftShadow = new THREE.Mesh(footShadowGeo, this.leftShadowMat);
    this.leftShadow.rotation.x = -Math.PI / 2;
    this.leftShadow.scale.set(1.0, 0.65, 1.0);
    this.leftShadow.position.set(-0.42, 0.015, 0);

    this.rightShadow = new THREE.Mesh(footShadowGeo, this.rightShadowMat);
    this.rightShadow.rotation.x = -Math.PI / 2;
    this.rightShadow.scale.set(1.0, 0.65, 1.0);
    this.rightShadow.position.set(0.42, 0.015, 0);

    // Soft ambient body ground shadow under feet
    const bodyShadow = new THREE.Mesh(
      new THREE.CircleGeometry(1.05, 32),
      new THREE.MeshBasicMaterial({ color: 0x160726, transparent: true, opacity: 0.22 })
    );
    bodyShadow.rotation.x = -Math.PI / 2;
    bodyShadow.scale.set(1.0, 0.55, 1.0);
    bodyShadow.position.set(0, 0.01, 0);

    this.performerGroup.add(bodyShadow, this.leftShadow, this.rightShadow);
    this.scene.add(this.performerGroup);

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
        mesh: m, vx: 0, vy: 0, vz: 0,
        rx: (Math.random() - 0.5) * 0.14,
        ry: (Math.random() - 0.5) * 0.14
      });
    }

    // 3D Emote Particle Pool (floating hearts & golden stars when player taps Pose buttons!)
    const makeEmoteTex = (emoji) => {
      const ec = document.createElement("canvas");
      ec.width = 96; ec.height = 96;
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
    for (let i = 0; i < 24; i++) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.heartTex, transparent: true, opacity: 0 }));
      sp.visible = false;
      this.scene.add(sp);
      this.emoteParticles.push({ sprite: sp, vx: 0, vy: 0, vz: 0, age: 99 });
    }

    // Drifting ambient fairy-dust bokeh through the spotlights
    const bPos = [];
    for (let i = 0; i < 120; i++) {
      bPos.push((Math.random() - 0.5) * 16, 0.5 + Math.random() * 10, -10 + Math.random() * 18);
    }
    const bGeo = new THREE.BufferGeometry();
    bGeo.setAttribute("position", new THREE.Float32BufferAttribute(bPos, 3));
    this.bokehPoints = new THREE.Points(bGeo, new THREE.PointsMaterial({
      color: 0xffe8f7, size: 0.16, transparent: true, opacity: 0.65
    }));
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
  }

  setSpeed(scale) { this.speedScale = scale; }
  setCameraMode(mode) { this.cameraMode = mode; }

  spawnStepRing(worldX, worldZ) {
    const slot = this.stepRings.find(r => r.age > 0.65) || this.stepRings[0];
    slot.age = 0;
    slot.mesh.visible = true;
    slot.mesh.position.set(worldX, 0.025, worldZ);
    slot.mesh.scale.setScalar(0.5);
    slot.mat.opacity = 0.85;
  }

  // Draws an articulated walking frame onto this.animCanvas so her legs actually step,
  // her planted foot stays locked at FOOT_SOLE_Y, her skirt sways, and her head stabilizes!
  renderWalkFrame(walkPhase, strideAmp) {
    const ctx = this.animCtx;
    ctx.clearRect(0, 0, DOLL_W, DOLL_H);

    if (strideAmp < 0.01) {
      ctx.drawImage(this.sourceCanvas, 0, 0);
      if (this.currentLook && this.currentLook.pet && this.currentLook.pet !== "none") {
        drawPet(ctx, this.currentLook.pet, this.simTime * 5.2);
      }
      if (this.performerTex) this.performerTex.needsUpdate = true;
      return;
    }

    const s = Math.sin(walkPhase);
    const leftLift = Math.max(0, s) * strideAmp;            // >0 when left leg swings forward
    const rightLift = Math.max(0, -s) * strideAmp;          // >0 when right leg swings forward
    const hipSwayX = s * 11 * strideAmp;                    // confident catwalk hip shift
    const hipTilt = s * 0.042 * strideAmp;                  // sassy shoulder/hip tilt
    const weightDipY = Math.abs(Math.cos(walkPhase)) * 11 * strideAmp; // grounded dip on each plant!

    if (this.isLongGown) {
      // Long gown (princess gown / mermaid):
      // 1) Draw shoes stepping out cleanly under the hem!
      const drawFoot = (isLeft, lift) => {
        const sx = isLeft ? 200 : CENTER_X;
        const sw = isLeft ? (CENTER_X - 200) : (640 - CENTER_X);
        const sy = 975, sh = 145;
        ctx.save();
        const px = isLeft ? 345 : 490;
        ctx.translate(px, FOOT_SOLE_Y - lift * 24);
        ctx.rotate((isLeft ? -1 : 1) * lift * 0.14);
        ctx.scale(1 + lift * 0.09, 1 - lift * 0.04);
        ctx.drawImage(this.sourceCanvas, sx, sy, sw, sh, sx - px, sy - FOOT_SOLE_Y, sw, sh);
        ctx.restore();
      };
      drawFoot(true, leftLift);
      drawFoot(false, rightLift);

      // 2) Flowing torso & skirt with natural hem sway + grounded vertical weight transfer
      ctx.save();
      ctx.translate(CENTER_X + hipSwayX, NECK_Y + weightDipY);
      ctx.rotate(hipTilt);
      ctx.drawImage(
        this.sourceCanvas,
        0, NECK_Y - 12, DOLL_W, (FOOT_SOLE_Y - 12) - (NECK_Y - 12),
        -CENTER_X, -12, DOLL_W, (FOOT_SOLE_Y - 12) - (NECK_Y - 12)
      );
      ctx.restore();
    } else {
      // Short dresses / tutu / hoodie / two-piece / onesie:
      // 1) Articulated Left & Right Legs + Shoes!
      const drawLeg = (isLeft, lift) => {
        const sx = isLeft ? 160 : CENTER_X;
        const sw = isLeft ? (CENTER_X - 160) : (680 - CENTER_X);
        const sy = LEG_SPLIT_Y;
        const sh = DOLL_H - sy;
        const hipX = isLeft ? 360 : 474;
        ctx.save();
        // Planted leg stays locked at FOOT_SOLE_Y; stepping leg lifts & strides forward!
        ctx.translate(hipX + hipSwayX * 0.45, sy + weightDipY * 0.4 - lift * 28);
        ctx.rotate((isLeft ? -1 : 1) * lift * 0.15);
        ctx.scale(1 + lift * 0.085, 1 - lift * 0.05);
        ctx.drawImage(this.sourceCanvas, sx, sy, sw, sh, sx - hipX, 0, sw, sh);
        ctx.restore();
      };
      // Draw trailing/planted leg first, then stepping forward leg on top!
      if (leftLift >= rightLift) {
        drawLeg(false, rightLift);
        drawLeg(true, leftLift);
      } else {
        drawLeg(true, leftLift);
        drawLeg(false, rightLift);
      }

      // 2) Torso, arms & skirt (y = NECK_Y .. LEG_SPLIT_Y + overlap)
      ctx.save();
      ctx.translate(CENTER_X + hipSwayX, NECK_Y + weightDipY);
      ctx.rotate(hipTilt);
      ctx.drawImage(
        this.sourceCanvas,
        0, NECK_Y - 12, DOLL_W, (LEG_SPLIT_Y + 34) - (NECK_Y - 12),
        -CENTER_X, -12, DOLL_W, (LEG_SPLIT_Y + 34) - (NECK_Y - 12)
      );
      ctx.restore();
    }

    // 3) Stabilized Head, Hair & Tiara/Crown with charming counter-tilt!
    ctx.save();
    ctx.translate(CENTER_X + hipSwayX * 0.65, NECK_Y + weightDipY * 0.85);
    ctx.rotate(-hipTilt * 0.55);
    ctx.drawImage(
      this.sourceCanvas,
      0, 0, DOLL_W, NECK_Y + 12,
      -CENTER_X, -NECK_Y, DOLL_W, NECK_Y + 12
    );
    ctx.restore();

    // 4) Hopping Pet Sidekick trotting joyfully right beside the model!
    if (this.currentLook && this.currentLook.pet && this.currentLook.pet !== "none") {
      drawPet(ctx, this.currentLook.pet, walkPhase * 1.25);
    }

    // Update dual contact shadows on the 3D catwalk floor!
    if (this.leftShadow && this.rightShadow) {
      this.leftShadow.position.set(-0.42 + hipSwayX * 0.005, 0.015, leftLift * 0.35);
      this.rightShadow.position.set(0.42 + hipSwayX * 0.005, 0.015, rightLift * 0.35);
      this.leftShadowMat.opacity = 0.46 - leftLift * 0.24;
      this.rightShadowMat.opacity = 0.46 - rightLift * 0.24;
    }

    if (this.performerTex) this.performerTex.needsUpdate = true;
  }

  buildVenue(venueId) {
    this.init();
    if (this.venueGroup) this.scene.remove(this.venueGroup);

    this.venueGroup = new THREE.Group();
    this.spotCones = [];
    this.bulbMeshes = [];
    this.lightsticks = [];
    this.discoBall = null;

    const palettes = {
      mall:  { sky: 0x3b2260, catwalk: 0xff6da8, trim: 0x8ecae6, floor: 0x2a1847, spot: 0xfff0cc },
      city:  { sky: 0x1d1a4c, catwalk: 0xff5fa2, trim: 0xffd166, floor: 0x1d123b, spot: 0xffe8b0 },
      tv:    { sky: 0x180036, catwalk: 0x7209b7, trim: 0x4cc9f0, floor: 0x0e0022, spot: 0x72efdd },
      ny:    { sky: 0x0a0d2a, catwalk: 0xf72585, trim: 0xffd60a, floor: 0x08071c, spot: 0xfff3b0 },
      paris: { sky: 0x120b2e, catwalk: 0xff2d95, trim: 0xffd60a, floor: 0x100824, spot: 0xffe49e }
    };
    const pal = palettes[venueId] || palettes.mall;
    this.scene.background = new THREE.Color(pal.sky);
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
      color: pal.trim, emissive: pal.trim, emissiveIntensity: 0.75, roughness: 0.2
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

    // Back Stage Arch & Curtains
    const arch = new THREE.Mesh(new THREE.TorusGeometry(4.2, 0.32, 16, 48, Math.PI), trimMat);
    arch.position.set(0, 0.2, -12.5);
    this.venueGroup.add(arch);

    const curtainMat = new THREE.MeshStandardMaterial({
      color: venueId === "mall" ? 0x8ecae6 : (venueId === "tv" ? 0x4361ee : 0xa4133c),
      roughness: 0.8
    });
    for (let i = -5; i <= 5; i++) {
      if (Math.abs(i) < 2) continue;
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.72, 12, 14), curtainMat);
      col.position.set(i * 1.45, 5.5, -13.2);
      this.venueGroup.add(col);
    }

    // Sweeping Volumetric Spotlight Cones
    const coneGeo = new THREE.ConeGeometry(2.4, 14, 24, 1, true);
    coneGeo.translate(0, -7, 0);
    for (let i = 0; i < 4; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? pal.spot : pal.trim,
        transparent: true, opacity: 0.13, side: THREE.DoubleSide,
        depthWrite: false, blending: THREE.AdditiveBlending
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
          this.venueGroup.add(head, body);
          if ((Math.abs(Math.round(z)) + row) % 3 === 0) {
            const stick = new THREE.Mesh(
              new THREE.SphereGeometry(0.11, 8, 8),
              new THREE.MeshBasicMaterial({ color: stickColors[Math.abs(Math.round(z * 2)) % stickColors.length] })
            );
            const baseX = x - side * 0.25, baseY = 1.6 + row * 0.35;
            stick.position.set(baseX, baseY, z);
            this.venueGroup.add(stick);
            this.lightsticks.push({ mesh: stick, baseX, baseY, phase: z * 0.9 + row });
          }
        }
      }
    }

    // Iconic 3D Venue Landmarks
    if (venueId === "paris") {
      const tower = new THREE.Group();
      const tMat = new THREE.MeshStandardMaterial({ color: 0xffd60a, emissive: 0xff9505, emissiveIntensity: 0.45, metalness: 0.7, roughness: 0.3 });
      const legGeo = new THREE.CylinderGeometry(0.18, 0.48, 7, 6);
      for (const [lx, lz, rz, rx] of [[-1.6,-1.6,-0.22,0.22],[1.6,-1.6,0.22,0.22],[-1.6,1.6,-0.22,-0.22],[1.6,1.6,0.22,-0.22]]) {
        const leg = new THREE.Mesh(legGeo, tMat);
        leg.position.set(lx, 3.2, lz); leg.rotation.set(rx, 0, rz);
        tower.add(leg);
      }
      const mid = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 1.5, 6.5, 4), tMat);
      mid.position.y = 8.8; mid.rotation.y = Math.PI / 4;
      const spire = new THREE.Mesh(new THREE.ConeGeometry(0.45, 5.5, 4), tMat);
      spire.position.y = 14.5; spire.rotation.y = Math.PI / 4;
      const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.32, 12, 12), new THREE.MeshBasicMaterial({ color: 0xffffff }));
      beacon.position.y = 17.3;
      tower.add(mid, spire, beacon);
      tower.position.set(0, -0.3, -22);
      this.venueGroup.add(tower);
    } else if (venueId === "ny" || venueId === "city") {
      const bMat = new THREE.MeshStandardMaterial({ color: 0x161b40, roughness: 0.5, metalness: 0.4 });
      const winMat = new THREE.MeshBasicMaterial({ color: 0xffd60a });
      for (let i = -8; i <= 8; i++) {
        const h = 5 + ((Math.abs(i * 17) % 9) * 1.15);
        const w = 1.6 + (Math.abs(i) % 3) * 0.4;
        const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, 2.2), bMat);
        b.position.set(i * 2.25, h / 2 - 0.3, -22 - (Math.abs(i) % 3) * 2.5);
        this.venueGroup.add(b);
        for (let wy = 1.2; wy < h - 0.8; wy += 1.1) {
          const win = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.65, 0.22), winMat);
          win.position.set(b.position.x, wy, b.position.z + 1.12);
          this.venueGroup.add(win);
        }
      }
    } else if (venueId === "tv") {
      this.discoBall = new THREE.Mesh(
        new THREE.IcosahedronGeometry(1.55, 2),
        new THREE.MeshStandardMaterial({ color: 0xe9ecef, metalness: 0.95, roughness: 0.12, flatShading: true })
      );
      this.discoBall.position.set(0, 8.6, -4.5);
      this.venueGroup.add(this.discoBall);
      for (let r = 0; r < 3; r++) {
        const ring = new THREE.Mesh(
          new THREE.TorusGeometry(5.5 + r * 1.8, 0.12, 12, 48),
          new THREE.MeshBasicMaterial({ color: [0xff2d95, 0x4cc9f0, 0xffd60a][r] })
        );
        ring.position.set(0, 4.5, -14 - r * 2);
        this.venueGroup.add(ring);
      }
    } else {
      const colMat = new THREE.MeshStandardMaterial({ color: 0xf7e1ff, roughness: 0.3 });
      for (const sx of [-6.5, 6.5]) {
        for (const sz of [-8, -2, 4]) {
          const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 11, 16), colMat);
          pillar.position.set(sx, 5, sz);
          this.venueGroup.add(pillar);
        }
      }
    }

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
    for (const c of this.confetti) {
      c.mesh.visible = true;
      c.mesh.position.set((Math.random() - 0.5) * 9, 6 + Math.random() * 5, (Math.random() - 0.5) * 7 + 1);
      c.vx = (Math.random() - 0.5) * 0.04;
      c.vy = -(0.045 + Math.random() * 0.055);
      c.vz = (Math.random() - 0.5) * 0.04;
    }
  }

  triggerFlash() {
    const fl = this.flashLights[Math.floor(Math.random() * this.flashLights.length)];
    if (fl) fl.intensity = 60;
    cameraShutter();
  }

  setPerformerLook(look, isPlayer = true) {
    this.currentLook = look;
    this.isZoeyPerformer = isPlayer;
    this.isLongGown = !!(look && (look.style === "gown" || look.style === "mermaid"));
    // Composite model without pet into sourceCanvas so pet can hop independently at 60fps!
    compositeDoll(this.sourceCanvas, look, 0, { includePet: false, includeFingerPaint: isPlayer });
    this.renderWalkFrame(0, 0);
  }

  // Interactive Pose Burst ("kiss" floating hearts | "peace" golden stars | "twirl" 360° spin!)
  triggerEmote(kind) {
    if (!this.performerGroup) return;
    sparkleChime();
    this.triggerFlash();
    const pz = this.performerGroup.position.z;

    if (kind === "twirl") {
      this.triggerPreviewTwirl();
      return;
    }

    const tex = kind === "kiss" ? this.heartTex : this.starTex;
    this.emoteKind = kind;
    this.emoteTimer = 0.85;
    if (this.currentLook) {
      const tmp = Object.assign({}, this.currentLook, { expression: kind === "kiss" ? "kiss" : "wink" });
      compositeDoll(this.sourceCanvas, tmp, 0, { includePet: false });
      setTimeout(() => {
        if (this.currentLook) compositeDoll(this.sourceCanvas, this.currentLook, 0, { includePet: false });
      }, 900);
    }

    let spawned = 0;
    for (const p of this.emoteParticles) {
      if (spawned >= 12) break;
      p.age = 0;
      p.sprite.material.map = tex;
      p.sprite.material.opacity = 1;
      p.sprite.visible = true;
      p.sprite.scale.setScalar(0.55 + Math.random() * 0.4);
      p.sprite.position.set((Math.random() - 0.5) * 1.4, 2.2 + Math.random() * 1.4, pz + 0.3);
      p.vx = (Math.random() - 0.5) * 1.8;
      p.vy = 1.6 + Math.random() * 1.4;
      p.vz = (Math.random() - 0.5) * 0.8;
      spawned++;
    }
  }

  startLoop() {
    if (this.running) return;
    this.running = true;
    this.lastFrameTime = performance.now();
    const loop = (now) => {
      if (!this.running) return;
      this.raf = requestAnimationFrame(loop);
      const dt = Math.min(0.05, (now - this.lastFrameTime) * 0.001) * this.speedScale;
      this.lastFrameTime = now;
      this.simTime += dt;
      this.update(now, dt);
      this.renderer.render(this.scene, this.camera);
    };
    this.raf = requestAnimationFrame(loop);
  }

  stopLoop() {
    this.running = false;
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = null;
    stopRunwayMusic();
  }

  applyCamera(targetZ, defaultPos, defaultLook) {
    const aspectPad = Math.max(0, 0.85 - (this.camera ? this.camera.aspect : 1)) * 7.5;
    if (this.cameraMode === "side") {
      // Clear 3/4 side-angle catwalk view so you can see feet planted & striding!
      this.camera.position.set(5.4, 2.35, targetZ + 4.8 + aspectPad * 0.4);
      this.camera.lookAt(0, 1.85, targetZ);
    } else if (this.cameraMode === "low") {
      // Glamorous low-angle floor-level fashion photographer view!
      this.camera.position.set(1.2, 0.95, targetZ + 6.4 + aspectPad * 0.7);
      this.camera.lookAt(0, 2.2, targetZ);
    } else if (this.cameraMode === "front") {
      this.camera.position.set(0, 2.3, targetZ + 7.2 + aspectPad);
      this.camera.lookAt(0, 2.0, targetZ);
    } else {
      this.camera.position.set(defaultPos[0], defaultPos[1], defaultPos[2] + aspectPad);
      this.camera.lookAt(defaultLook[0], defaultLook[1], defaultLook[2]);
    }
  }

  update(now, dt) {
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
      if (fl.intensity > 0.1) fl.intensity *= 0.82;
      else fl.intensity = 0;
    }

    // Animate catwalk footstep sparkle rings
    for (const r of this.stepRings) {
      if (!r.mesh.visible) continue;
      r.age += dt;
      const prog = r.age / 0.6;
      if (prog >= 1) { r.mesh.visible = false; continue; }
      r.mesh.scale.setScalar(0.55 + prog * 1.45);
      r.mat.opacity = (1 - prog) * 0.85;
    }

    for (const c of this.confetti) {
      if (!c.mesh.visible) continue;
      c.mesh.position.x += c.vx + Math.sin(t * 3 + c.mesh.position.y) * 0.015;
      c.mesh.position.y += c.vy;
      c.mesh.position.z += c.vz;
      c.mesh.rotation.x += c.rx;
      c.mesh.rotation.y += c.ry;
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
      if (ep.age >= 1.35) { ep.sprite.visible = false; continue; }
      ep.sprite.position.x += ep.vx * dt;
      ep.sprite.position.y += ep.vy * dt;
      ep.sprite.position.z += ep.vz * dt;
      ep.sprite.material.opacity = Math.max(0, 1 - ep.age / 1.35);
    }

    const pElapsed = (now - this.phaseStart) * this.speedScale;
    const p = Math.min(1, Math.max(0, pElapsed / Math.max(1, this.phaseDur)));

    if (this.phase === "enter" || this.phase === "loop") {
      const cycleP = this.phase === "loop" ? ((this.simTime * 0.24) % 1.0) : p;
      const ease = cycleP < 0.5 ? 2 * cycleP * cycleP : 1 - Math.pow(-2 * cycleP + 2, 2) / 2;
      const z = this.phase === "loop" ? (-9.5 + cycleP * 14.0) : (-11.2 + ease * 15.2);

      // Advance articulated leg walk cycle + Rust WASM bouncy hair/gown/wing spring physics!
      this.walkCycle += dt * 7.8;
      const impX = -Math.cos(this.walkCycle) * 1.65;
      const impY = Math.sin(this.walkCycle * 2.0) * 1.45;
      stepWasmPhysics(dt, impX, impY, 0.75, t);
      if (this.currentLook) {
        compositeDoll(this.sourceCanvas, this.currentLook, 0, {
          includePet: false,
          usePhysics: true,
          includeFingerPaint: this.isZoeyPerformer
        });
      }
      this.renderWalkFrame(this.walkCycle, 1.0);

      // Detect exact foot-plant moment to trigger catwalk floor sparkle ring right under shoe!
      const sign = Math.sin(this.walkCycle) >= 0 ? 1 : -1;
      if (sign !== this.lastStepSign) {
        this.lastStepSign = sign;
        this.spawnStepRing(sign > 0 ? 0.42 : -0.42, z);
      }

      // Grounded position: y = 0.0 (NEVER floats off the catwalk!)
      this.performerGroup.position.set(0, 0, z);
      this.performerGroup.rotation.set(0, 0, 0);
      this.performerGroup.scale.setScalar(1);

      this.applyCamera(z, [Math.sin(t * 0.7) * 1.4, 2.55, 11.4 - ease * 1.1], [0, 2.1, Math.max(-2, z - 0.8)]);
      this.keyLight.target.position.set(0, 2.0, z);
    } else if (this.phase === "pose") {
      // Smoothly settle legs to confident standing pose while spinning 360° with centrifugal hair/gown flare!
      const spinWhip = p < 0.55 ? Math.sin((p / 0.55) * Math.PI * 2.0) * 3.2 : 0.0;
      stepWasmPhysics(dt, spinWhip, -Math.abs(spinWhip) * 0.35, 0.5, t);
      if (this.currentLook) {
        compositeDoll(this.sourceCanvas, this.currentLook, 0, {
          includePet: false,
          usePhysics: true,
          includeFingerPaint: this.isZoeyPerformer
        });
      }
      this.renderWalkFrame(0, 0);
      if (this.leftShadow && this.rightShadow) {
        this.leftShadow.position.set(-0.42, 0.015, 0);
        this.rightShadow.position.set(0.42, 0.015, 0);
        this.leftShadowMat.opacity = 0.46;
        this.rightShadowMat.opacity = 0.46;
      }

      let rotY = 0, rotZ = 0, scale = 1;
      if (p < 0.55) {
        const sp = p / 0.55;
        rotY = (1 - Math.pow(1 - sp, 3)) * Math.PI * 2;
        scale = 1 + Math.sin(sp * Math.PI) * 0.05;
      } else {
        const hp = (p - 0.55) / 0.45;
        rotZ = Math.sin(hp * Math.PI) * -0.06;
        scale = 1 + Math.sin(hp * Math.PI) * 0.04;
      }
      // Keep shoes planted at y = 0.0 during the twirl!
      this.performerGroup.position.set(0, 0, 4.0);
      this.performerGroup.rotation.set(0, rotY, rotZ);
      this.performerGroup.scale.setScalar(scale);

      const camZoom = Math.sin(p * Math.PI);
      this.applyCamera(4.0, [Math.sin(p * Math.PI * 1.5) * 0.8, 2.4, 10.6 - camZoom * 0.8], [0, 2.3, 4.0]);
      this.keyLight.target.position.set(0, 2.2, 4.0);
    } else if (this.phase === "exit") {
      const ease = p * p * (3 - 2 * p);
      const z = 4.0 - ease * 15.2;
      this.walkCycle += dt * 7.8;
      stepWasmPhysics(dt, Math.cos(this.walkCycle) * 1.5, Math.sin(this.walkCycle * 2.0) * 1.35, 0.65, t);
      if (this.currentLook) {
        compositeDoll(this.sourceCanvas, this.currentLook, 0, {
          includePet: false,
          usePhysics: true,
          includeFingerPaint: this.isZoeyPerformer
        });
      }
      this.renderWalkFrame(this.walkCycle, 1.0);
      this.performerGroup.position.set(0, 0, z);
      this.performerGroup.rotation.set(0, 0, 0);
      this.performerGroup.scale.setScalar(1);
      this.applyCamera(z, [0, 2.6 + ease * 0.4, 10.6 + ease * 1.0], [0, 2.1, z]);
    }
  }

  // Interactive Continuous Preview Mode for Derek's Test Panel!
  startLoopWalk(look) {
    this.setPerformerLook(look);
    this.performerGroup.visible = true;
    this.phase = "loop";
    this.phaseStart = performance.now();
    this.startLoop();
  }

  triggerPreviewTwirl() {
    triggerPhysicsJolt(14.0, -4.5, 65);
    this.phase = "pose";
    this.phaseStart = performance.now();
    this.phaseDur = 2100;
    this.burstConfetti();
    applause(1.2);
    setTimeout(() => {
      if (this.running && this.phase === "pose") {
        this.phase = "loop";
      }
    }, 2200);
  }

  async walkPerformer(look, isZoey, onPose) {
    this.setPerformerLook(look, isZoey);
    this.performerGroup.visible = true;
    this.startLoop();
    startRunwayMusic();

    const flashTimers = [];
    for (let i = 0; i < 6; i++) {
      flashTimers.push(setTimeout(() => this.triggerFlash(), 550 + i * 520 + Math.random() * 220));
    }

    // Phase 1: Grounded articulated walk down catwalk
    this.phase = "enter";
    this.phaseStart = performance.now();
    this.phaseDur = 3600;
    await new Promise(r => setTimeout(r, 3600 / this.speedScale));
    if (!this.running) { flashTimers.forEach(clearTimeout); return; }

    // Phase 2: Grounded 360° Twirl + Pose + Confetti
    this.phase = "pose";
    this.phaseStart = performance.now();
    this.phaseDur = 2100;
    applause(1.7);
    this.triggerFlash();
    setTimeout(() => this.triggerFlash(), 450);
    setTimeout(() => this.triggerFlash(), 900);
    if (isZoey) this.burstConfetti();
    if (onPose) onPose();
    await new Promise(r => setTimeout(r, 2100 / this.speedScale));
    if (!this.running) { flashTimers.forEach(clearTimeout); return; }

    // Phase 3: Grounded walk exit
    this.phase = "exit";
    this.phaseStart = performance.now();
    this.phaseDur = 2200;
    await new Promise(r => setTimeout(r, 2200 / this.speedScale));

    flashTimers.forEach(clearTimeout);
    this.performerGroup.visible = false;
    this.phase = "idle";
  }
}
