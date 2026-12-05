import * as THREE from 'three';
import { getGlyphTexture, disposeGlyphTextures, type GlyphAccent } from './glyphTexture';
import { createRunnerMesh } from './runnerMesh';
import { isLeapGap } from '../sim/crossings';
import type {
  CrossingGraph,
  CrossingId,
  GameState,
  LogicalSlot,
  SimEvent,
  StoneNode,
} from '../sim/types';

export interface SceneRenderer {
  syncCrossing(graph: CrossingGraph, crossingId: CrossingId): void;
  render(
    state: Readonly<GameState>,
    events: SimEvent[],
    getGlyph: (slot: LogicalSlot) => string,
    dt: number,
    reducedMotion: boolean
  ): void;
  resize(): void;
  dispose(): void;
}

interface StoneVisual {
  node: StoneNode;
  group: THREE.Group;
  glyphMesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  baseY: number;
  dipOffset: number;
  lastGlyphKey: string;
}

interface ExpandingRing {
  mesh: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  age: number;
  maxAge: number;
  maxScale: number;
}

interface SplashParticle {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  maxAge: number;
}

const BIOME_PALETTES = {
  ford: { sky: 0x9cd3e8, fog: 0x9cd3e8, water: 0x1e5b63, sun: 0xfff5e0, sunIntensity: 1.55 },
  spillway: { sky: 0xd9c2a3, fog: 0xd9c2a3, water: 0x204d5c, sun: 0xffe0b2, sunIntensity: 1.65 },
  cloud: { sky: 0xf2b880, fog: 0xf6cfa8, water: 0xe8d9c8, sun: 0xffd28e, sunIntensity: 1.85 },
};

export function createSceneRenderer(canvas: HTMLCanvasElement): SceneRenderer {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(BIOME_PALETTES.ford.sky);
  scene.fog = new THREE.Fog(BIOME_PALETTES.ford.fog, 22, 58);

  const camera = new THREE.PerspectiveCamera(34, 16 / 9, 0.1, 120);

  // Lights
  const hemi = new THREE.HemisphereLight(0xdff4ff, 0x2c4b47, 0.85);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xfff5e0, 1.55);
  sun.position.set(10, 18, 6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(512, 512);
  sun.shadow.camera.near = 2;
  sun.shadow.camera.far = 45;
  const d = 14;
  sun.shadow.camera.left = -d;
  sun.shadow.camera.right = d;
  sun.shadow.camera.top = d;
  sun.shadow.camera.bottom = -d;
  sun.shadow.bias = -0.0005;
  scene.add(sun);
  scene.add(sun.target);

  // Water plane
  const waterGeo = new THREE.PlaneGeometry(90, 260, 16, 36);
  waterGeo.rotateX(-Math.PI / 2);
  const waterMat = new THREE.MeshStandardMaterial({
    color: BIOME_PALETTES.ford.water,
    roughness: 0.25,
    metalness: 0.15,
    flatShading: true,
  });
  const waterMesh = new THREE.Mesh(waterGeo, waterMat);
  waterMesh.position.set(0, -0.32, 60);
  waterMesh.receiveShadow = true;
  scene.add(waterMesh);
  const waterBasePos = waterGeo.attributes.position.array.slice() as Float32Array;

  // Clouds layer (for Cloud Crossing & Endless sky tiers)
  const cloudGroup = new THREE.Group();
  const cloudMat = new THREE.MeshStandardMaterial({ color: 0xfff8ef, roughness: 0.9, flatShading: true });
  for (let i = 0; i < 24; i++) {
    const puff = new THREE.Mesh(new THREE.DodecahedronGeometry(1.4 + (i % 3) * 0.7, 0), cloudMat);
    puff.scale.set(1.8, 0.55, 1.3);
    puff.position.set(((i * 7.3) % 28) - 14, 6.2 + (i % 4) * 0.65, i * 4.2 - 6);
    cloudGroup.add(puff);
  }
  cloudGroup.visible = false;
  scene.add(cloudGroup);

  // World groups
  const banksGroup = new THREE.Group();
  scene.add(banksGroup);

  const stonesGroup = new THREE.Group();
  scene.add(stonesGroup);

  const vfxGroup = new THREE.Group();
  scene.add(vfxGroup);

  const runner = createRunnerMesh();
  scene.add(runner.root);

  // Reusable materials
  const stableMat = new THREE.MeshStandardMaterial({ color: 0xf2ede2, roughness: 0.72, flatShading: true });
  const sinkerMat = new THREE.MeshStandardMaterial({ color: 0xc9c3b8, roughness: 0.85, flatShading: true });
  const crackMat = new THREE.MeshBasicMaterial({ color: 0x3b3732 });
  const mossyMat = new THREE.MeshStandardMaterial({ color: 0xdfe3d6, roughness: 0.6, flatShading: true });
  const mossTuftMat = new THREE.MeshStandardMaterial({ color: 0x4a8c4f, roughness: 0.85, flatShading: true });
  const shortcutRingMat = new THREE.MeshBasicMaterial({ color: 0xf2994a, side: THREE.DoubleSide });
  const leapChevronMat = new THREE.MeshBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0.85, side: THREE.DoubleSide });
  const grassMat = new THREE.MeshStandardMaterial({ color: 0x4f8a4b, roughness: 0.9, flatShading: true });
  const concreteMat = new THREE.MeshStandardMaterial({ color: 0xd8d2c5, roughness: 0.8, flatShading: true });
  const lanternGlowMat = new THREE.MeshBasicMaterial({ color: 0xffcf70 });

  const stoneVisuals = new Map<number, StoneVisual>();
  const rings: ExpandingRing[] = [];
  const particles: SplashParticle[] = [];

  let currentCrossingId: CrossingId = 'ford';
  let syncedStoneCount = 0;
  let elapsedRenderTime = 0;
  let shakeIntensity = 0;
  let camX = 0;
  let camY = 9.5;
  let camZ = -7.5;

  const clearGroup = (g: THREE.Group): void => {
    while (g.children.length > 0) {
      g.remove(g.children[0]);
    }
  };

  const buildBanks = (graph: CrossingGraph, crossingId: CrossingId): void => {
    clearGroup(banksGroup);
    const startY = crossingId === 'cloud' ? 10 : 0;

    // Starting bank platform
    const startBank = new THREE.Mesh(new THREE.BoxGeometry(9, 1.2, 4.2), grassMat);
    startBank.position.set(0, startY - 0.6, -1.7);
    startBank.receiveShadow = true;
    banksGroup.add(startBank);

    const startLip = new THREE.Mesh(new THREE.BoxGeometry(9, 0.22, 0.7), concreteMat);
    startLip.position.set(0, startY - 0.05, 0.25);
    startLip.receiveShadow = true;
    banksGroup.add(startLip);

    // Decorative riverside embankments, boulders, and reeds along both sides for lush parkour-park depth
    if (crossingId !== 'cloud') {
      const bankLen = crossingId === 'endless' ? 160 : graph.finishZ + 12;
      for (const side of [-1, 1]) {
        const slope = new THREE.Mesh(new THREE.BoxGeometry(8, 2.4, bankLen), grassMat);
        slope.position.set(side * 9.5, startY + 0.35, bankLen * 0.45 - 4);
        slope.rotation.z = side * 0.22;
        slope.receiveShadow = true;
        banksGroup.add(slope);

        const curb = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.5, bankLen), concreteMat);
        curb.position.set(side * 5.4, startY - 0.15, bankLen * 0.45 - 4);
        curb.receiveShadow = true;
        banksGroup.add(curb);

        // Stylized low-poly trees / bushes along embankments
        for (let z = 2; z < Math.min(bankLen - 6, 72); z += 6.5) {
          const bush = new THREE.Mesh(
            new THREE.DodecahedronGeometry(0.75 + ((z * 3) % 3) * 0.22, 0),
            mossTuftMat
          );
          bush.position.set(side * (6.6 + (z % 2) * 0.8), startY + 0.9, z);
          bush.castShadow = true;
          banksGroup.add(bush);
        }
      }
    }

    // Finish bank + iconic stairs (for discrete crossings)
    if (crossingId !== 'endless') {
      const fz = graph.finishZ;
      const fy = graph.finishY;
      const farBank = new THREE.Mesh(new THREE.BoxGeometry(12, 1.4, 8), grassMat);
      farBank.position.set(0, fy - 0.65, fz + 3.2);
      farBank.receiveShadow = true;
      banksGroup.add(farBank);

      // Finish stairs ascending the far bank (echoing the reference photo)
      for (let step = 0; step < 6; step++) {
        const stair = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.22, 0.65), concreteMat);
        stair.position.set(0, fy + step * 0.22, fz + 0.4 + step * 0.58);
        stair.castShadow = true;
        stair.receiveShadow = true;
        banksGroup.add(stair);
      }

      if (crossingId === 'cloud') {
        for (const lx of [-1.8, 1.8]) {
          const post = new THREE.Mesh(new THREE.BoxGeometry(0.28, 1.6, 0.28), concreteMat);
          post.position.set(lx, fy + 0.8, fz + 0.3);
          const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 0.42), lanternGlowMat);
          lamp.position.set(lx, fy + 1.65, fz + 0.3);
          banksGroup.add(post, lamp);
        }
      }
    }
  };

  const buildStoneVisual = (node: StoneNode, allById: Map<number, StoneNode>): StoneVisual => {
    const group = new THREE.Group();
    group.position.set(node.x, node.y, node.z);

    const segments = node.type === 'sinker' ? 7 : 10;
    const height = node.isShortcut ? 0.34 : 0.42;
    const mat =
      node.type === 'sinker' ? sinkerMat : node.type === 'mossy' ? mossyMat : stableMat;

    const baseGeo = new THREE.CylinderGeometry(node.radius, node.radius * 0.92, height, segments);
    const baseMesh = new THREE.Mesh(baseGeo, mat);
    baseMesh.position.y = -height * 0.5;
    baseMesh.castShadow = true;
    baseMesh.receiveShadow = true;
    group.add(baseMesh);

    // Distinct shape tells per stone type (Design Law #2: Shape before color)
    if (node.type === 'sinker') {
      const crack1 = new THREE.Mesh(new THREE.BoxGeometry(node.radius * 1.4, 0.02, 0.05), crackMat);
      crack1.position.set(0, 0.01, 0);
      crack1.rotation.y = 0.55;
      const crack2 = new THREE.Mesh(new THREE.BoxGeometry(node.radius * 1.1, 0.02, 0.045), crackMat);
      crack2.position.set(0.08, 0.01, -0.05);
      crack2.rotation.y = -0.85;
      group.add(crack1, crack2);
    } else if (node.type === 'mossy') {
      for (let m = 0; m < 6; m++) {
        const ang = (m / 6) * Math.PI * 2 + 0.3;
        const tuft = new THREE.Mesh(new THREE.DodecahedronGeometry(0.14, 0), mossTuftMat);
        tuft.scale.set(1.2, 0.6, 1.2);
        tuft.position.set(
          Math.cos(ang) * (node.radius * 0.86),
          0.02,
          Math.sin(ang) * (node.radius * 0.86)
        );
        group.add(tuft);
      }
    }

    if (node.isShortcut) {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(node.radius * 1.05, node.radius * 1.2, 24),
        shortcutRingMat
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.02;
      group.add(ring);
    }

    // Leap Gap marker chevrons for shortcut / long edges
    for (const nextId of node.nextIds) {
      const target = allById.get(nextId);
      if (target && isLeapGap(node, target)) {
        const midX = (target.x - node.x) * 0.45;
        const midY = (target.y - node.y) * 0.45 + 0.35;
        const midZ = (target.z - node.z) * 0.45;
        const chev = new THREE.Mesh(new THREE.RingGeometry(0.18, 0.28, 12), leapChevronMat);
        chev.rotation.x = -Math.PI / 2;
        chev.position.set(midX, midY, midZ);
        group.add(chev);
      }
    }

    // Top glyph decal — rotated +PI around Y so glyphs face right-side-up toward the camera (-Z looking +Z)
    const glyphGeo = new THREE.PlaneGeometry(node.radius * 1.48, node.radius * 1.48);
    glyphGeo.rotateX(-Math.PI / 2);
    glyphGeo.rotateY(Math.PI);
    const glyphMat = new THREE.MeshBasicMaterial({
      map: getGlyphTexture('?', 'neutral'),
      transparent: true,
      depthWrite: false,
    });
    const glyphMesh = new THREE.Mesh(glyphGeo, glyphMat);
    glyphMesh.position.y = 0.032;
    group.add(glyphMesh);

    // Subtle dark wet-waterline collar at base of each stone for diorama depth
    const wetCollar = new THREE.Mesh(
      new THREE.CylinderGeometry(node.radius * 1.03, node.radius * 1.08, 0.14, segments),
      new THREE.MeshStandardMaterial({ color: 0x3b494e, roughness: 0.4, flatShading: true })
    );
    wetCollar.position.y = -height + 0.05;
    group.add(wetCollar);

    stonesGroup.add(group);
    return {
      node,
      group,
      glyphMesh,
      baseY: node.y,
      dipOffset: 0,
      lastGlyphKey: '',
    };
  };

  const syncCrossing = (graph: CrossingGraph, crossingId: CrossingId): void => {
    currentCrossingId = crossingId;
    clearGroup(stonesGroup);
    stoneVisuals.clear();
    syncedStoneCount = graph.stones.length;

    const allById = new Map(graph.stones.map((s) => [s.id, s]));
    for (const stone of graph.stones) {
      stoneVisuals.set(stone.id, buildStoneVisual(stone, allById));
    }

    buildBanks(graph, crossingId);

    const pal =
      crossingId === 'cloud'
        ? BIOME_PALETTES.cloud
        : crossingId === 'spillway'
          ? BIOME_PALETTES.spillway
          : BIOME_PALETTES.ford;

    scene.background = new THREE.Color(pal.sky);
    scene.fog = new THREE.Fog(pal.fog, 22, 58);
    waterMat.color.setHex(pal.water);
    sun.color.setHex(pal.sun);
    sun.intensity = pal.sunIntensity;
    waterMesh.visible = crossingId !== 'cloud';
    cloudGroup.visible = crossingId === 'cloud';
  };

  const spawnRing = (x: number, y: number, z: number, color: number, maxScale: number, maxAge = 0.55): void => {
    const geo = new THREE.RingGeometry(0.25, 0.36, 20);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y + 0.04, z);
    vfxGroup.add(mesh);
    rings.push({ mesh, age: 0, maxAge, maxScale });
  };

  const spawnSplashPlume = (x: number, y: number, z: number, isSky: boolean): void => {
    const color = isSky ? 0xfff8ef : 0xdff8ff;
    spawnRing(x, y, z, color, isSky ? 3.2 : 2.6, 0.65);
    const count = isSky ? 12 : 16;
    const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.6 });
    const geo = new THREE.DodecahedronGeometry(isSky ? 0.22 : 0.12, 0);
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2 + Math.random() * 0.3;
      const spd = 1.4 + Math.random() * 2.2;
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y + 0.1, z);
      vfxGroup.add(m);
      particles.push({
        mesh: m,
        vx: Math.cos(ang) * spd,
        vy: isSky ? 1.8 + Math.random() * 1.8 : 3.2 + Math.random() * 2.8,
        vz: Math.sin(ang) * spd,
        age: 0,
        maxAge: 0.55 + Math.random() * 0.25,
      });
    }
  };

  const render = (
    state: Readonly<GameState>,
    events: SimEvent[],
    getGlyph: (slot: LogicalSlot) => string,
    dt: number,
    reducedMotion: boolean
  ): void => {
    elapsedRenderTime += dt;

    // Handle Endless graph growth seamlessly
    if (state.graph.stones.length !== syncedStoneCount) {
      const allById = new Map(state.graph.stones.map((s) => [s.id, s]));
      for (const stone of state.graph.stones) {
        if (!stoneVisuals.has(stone.id)) {
          stoneVisuals.set(stone.id, buildStoneVisual(stone, allById));
        }
      }
      syncedStoneCount = state.graph.stones.length;
    }

    // Endless altitude sky/cloud blending
    if (currentCrossingId === 'endless') {
      const skyBlend = Math.min(1, Math.max(0, (state.playerY - 1.5) / 8.5));
      cloudGroup.visible = skyBlend > 0.15;
      const cA = new THREE.Color(BIOME_PALETTES.ford.sky);
      const cB = new THREE.Color(BIOME_PALETTES.cloud.sky);
      const mixed = cA.lerp(cB, skyBlend);
      scene.background = mixed;
      if (scene.fog instanceof THREE.Fog) scene.fog.color.copy(mixed);
    }

    // Process sim events for VFX & shake
    for (const ev of events) {
      if (ev.type === 'LAND') {
        const sv = stoneVisuals.get(ev.stoneId);
        if (sv) {
          sv.dipOffset = -0.14;
          spawnRing(sv.node.x, sv.node.y, sv.node.z, ev.isShortcut ? 0xffcf70 : 0xe6fbff, 1.9, 0.45);
        }
      } else if (ev.type === 'WOBBLE_START') {
        if (!reducedMotion) shakeIntensity = Math.max(shakeIntensity, 0.14);
        const sv = stoneVisuals.get(ev.stoneId);
        if (sv) spawnRing(sv.node.x, sv.node.y, sv.node.z, 0xf59e0b, 1.7, 0.4);
      } else if (ev.type === 'COMPOSED_SAVE') {
        const sv = stoneVisuals.get(ev.stoneId);
        if (sv) spawnRing(sv.node.x, sv.node.y, sv.node.z, 0xffffff, 2.3, 0.45);
      } else if (ev.type === 'SPLASH') {
        if (!reducedMotion) shakeIntensity = Math.max(shakeIntensity, 0.28);
        spawnSplashPlume(ev.x, ev.y, ev.z, ev.isSky);
      }
    }

    // Update stone visuals, live glyphs, sinker drop, and floating bob
    const stonesById = new Map<number, StoneNode>(state.graph.stones.map((s) => [s.id, s]));
    const activeNextIds = new Set<number>();
    if (state.currentStoneId === null && state.graph.stones.length > 0) {
      activeNextIds.add(state.graph.stones[0].id);
    } else if (state.currentStoneId !== null) {
      const cur = stonesById.get(state.currentStoneId);
      if (cur) {
        for (const nid of cur.nextIds) activeNextIds.add(nid);
      }
    }

    for (const sv of stoneVisuals.values()) {
      sv.dipOffset += (0 - sv.dipOffset) * Math.min(1, dt * 14);
      let sinkY = 0;
      let rotZ = 0;

      if (sv.node.id === state.currentStoneId && sv.node.type === 'sinker') {
        const frac = Math.min(1, state.sinkElapsed / sv.node.sinkDuration);
        sinkY = -frac * (currentCrossingId === 'cloud' ? 1.4 : 0.42);
        rotZ = Math.sin(elapsedRenderTime * 36) * 0.06 * frac;
      }
      if (sv.node.id === state.currentStoneId && state.playerState === 'Wobbling') {
        rotZ = Math.sin(elapsedRenderTime * 28) * 0.14;
      }

      const floatBob =
        currentCrossingId === 'cloud' || sv.baseY > 4
          ? Math.sin(elapsedRenderTime * 2.2 + sv.node.id * 0.9) * 0.07
          : 0;

      sv.group.position.y = sv.baseY + sv.dipOffset + sinkY + floatBob;
      sv.group.rotation.z = rotZ;

      const label = getGlyph(sv.node.slot);
      let accent: GlyphAccent = 'neutral';
      if (activeNextIds.has(sv.node.id)) {
        accent = sv.node.isShortcut ? 'shortcut' : state.mode === 'stride' ? sv.node.side : 'active';
      } else if (sv.node.isShortcut) {
        accent = 'shortcut';
      } else if (state.mode === 'stride') {
        accent = sv.node.side;
      }

      const glyphKey = `${label}|${accent}`;
      if (sv.lastGlyphKey !== glyphKey) {
        sv.glyphMesh.material.map = getGlyphTexture(label, accent);
        sv.glyphMesh.material.needsUpdate = true;
        sv.lastGlyphKey = glyphKey;
      }
    }

    // Animate water waves
    if (waterMesh.visible) {
      const pos = waterGeo.attributes.position.array as Float32Array;
      const speed = currentCrossingId === 'spillway' ? 3.2 : 1.7;
      for (let i = 0; i < pos.length; i += 3) {
        const x = waterBasePos[i];
        const z = waterBasePos[i + 2];
        pos[i + 1] = Math.sin(z * 0.45 - elapsedRenderTime * speed + x * 0.2) * 0.08;
      }
      waterGeo.attributes.position.needsUpdate = true;
      waterMesh.position.z = state.playerZ + 40;
    }

    // Drift clouds gently
    if (cloudGroup.visible) {
      cloudGroup.position.z = Math.floor(state.playerZ / 16) * 16;
      for (let i = 0; i < cloudGroup.children.length; i++) {
        cloudGroup.children[i].position.x += Math.sin(elapsedRenderTime * 0.4 + i) * dt * 0.12;
      }
    }

    // Update runner
    runner.update(state, stonesById, dt);

    // Update expanding rings
    for (let i = rings.length - 1; i >= 0; i--) {
      const r = rings[i];
      r.age += dt;
      if (r.age >= r.maxAge) {
        vfxGroup.remove(r.mesh);
        r.mesh.geometry.dispose();
        r.mesh.material.dispose();
        rings.splice(i, 1);
      } else {
        const p = r.age / r.maxAge;
        const sc = 0.6 + p * r.maxScale;
        r.mesh.scale.set(sc, sc, sc);
        r.mesh.material.opacity = (1 - p) * 0.85;
      }
    }

    // Update splash particles
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.age += dt;
      if (p.age >= p.maxAge) {
        vfxGroup.remove(p.mesh);
        particles.splice(i, 1);
      } else {
        p.vy -= 12 * dt;
        p.mesh.position.x += p.vx * dt;
        p.mesh.position.y += p.vy * dt;
        p.mesh.position.z += p.vz * dt;
        const s = 1 - p.age / p.maxAge;
        p.mesh.scale.setScalar(Math.max(0.05, s));
      }
    }

    // Smooth 3/4 camera leading 2.2m ahead of runner (adapts for portrait mobile above thumb pads)
    const isPortrait = camera.aspect < 1;
    const leadZ = state.playerZ + (isPortrait ? 1.8 : 2.2);
    const targetCamX = state.playerX * 0.45 + (isPortrait ? 1.4 : 2.2);
    const targetCamY = state.playerY + (isPortrait ? 10.6 : 9.4);
    const targetCamZ = leadZ - (isPortrait ? 10.2 : 9.2);

    const dampZ = 1 - Math.exp(-6.5 * dt);
    const dampX = 1 - Math.exp(-4.0 * dt);
    camX += (targetCamX - camX) * dampX;
    camY += (targetCamY - camY) * dampZ;
    camZ += (targetCamZ - camZ) * dampZ;

    shakeIntensity = Math.max(0, shakeIntensity - dt * 1.4);
    const sx = reducedMotion ? 0 : (Math.random() - 0.5) * shakeIntensity;
    const sy = reducedMotion ? 0 : (Math.random() - 0.5) * shakeIntensity;

    camera.position.set(camX + sx, camY + sy, camZ);
    camera.lookAt(state.playerX * 0.35, state.playerY + (isPortrait ? -0.4 : 0.3), leadZ + 1.4);

    // Follow player with shadow light
    sun.position.set(state.playerX + 10, state.playerY + 18, state.playerZ + 6);
    sun.target.position.set(state.playerX, state.playerY, state.playerZ + 4);

    renderer.render(scene, camera);
  };

  const resize = (): void => {
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    camera.aspect = w / h;
    camera.fov = camera.aspect < 1 ? 44 : 34;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
  };

  resize();

  return {
    syncCrossing,
    render,
    resize,
    dispose: () => {
      disposeGlyphTextures();
      renderer.dispose();
    },
  };
}
