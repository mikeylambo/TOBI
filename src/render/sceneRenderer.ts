import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { getGlyphTexture, disposeGlyphTextures, type GlyphAccent } from './glyphTexture';
import { createRunnerMesh } from './runnerMesh';
import {
  createLimestoneTextures,
  createSkyDomeMaterial,
  createWaterShaderMaterial,
} from './shaders';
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
  syncCrossing(graph: CrossingGraph, crossingId: CrossingId, pbStoneIndex?: number): void;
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
  foamRing: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial> | null;
  baseY: number;
  dipOffset: number;
  revealPop: number;
  wasMistVeiled: boolean;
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

interface AmbientPetal {
  mesh: THREE.Mesh;
  baseX: number;
  baseY: number;
  zOffset: number;
  phase: number;
  speed: number;
}

const BIOME_PALETTES = {
  ford: {
    zenith: 0x3b8ec9,
    horizon: 0xd4eff7,
    fog: 0xcbe8f2,
    deepWater: 0x0e4d5a,
    shallowWater: 0x269294,
    sun: 0xfff5db,
    sunIntensity: 1.7,
    flowSpeed: 1.0,
    petalColor: 0xffc6d3,
  },
  spillway: {
    zenith: 0x4573a6,
    horizon: 0xf2d3b1,
    fog: 0xe6cbb0,
    deepWater: 0x113e52,
    shallowWater: 0x2a7a8a,
    sun: 0xffe0b2,
    sunIntensity: 1.8,
    flowSpeed: 1.85,
    petalColor: 0xffe4b5,
  },
  cloud: {
    zenith: 0x5c4d8a,
    horizon: 0xf7b98c,
    fog: 0xf5c49d,
    deepWater: 0x3b3556,
    shallowWater: 0x705c8a,
    sun: 0xffd089,
    sunIntensity: 1.95,
    flowSpeed: 0.8,
    petalColor: 0xffe08a,
  },
};

export function createSceneRenderer(canvas: HTMLCanvasElement): SceneRenderer {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(BIOME_PALETTES.ford.fog, 24, 64);

  const camera = new THREE.PerspectiveCamera(34, 16 / 9, 0.1, 160);

  // Subtle selective bloom post-processing (high threshold keeps glyphs razor-sharp)
  const composer = new EffectComposer(renderer);
  const renderPass = new RenderPass(scene, camera);
  const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(canvas.clientWidth || 1280, canvas.clientHeight || 720),
    0.26, // strength
    0.55, // radius
    0.88  // threshold — only bright sparkles, lanterns, and save bursts bloom
  );
  const outputPass = new OutputPass();
  composer.addPass(renderPass);
  composer.addPass(bloomPass);
  composer.addPass(outputPass);

  // Atmospheric Sky Dome (instant fallback until equirectangular painterly skyboxes load)
  const skyMat = createSkyDomeMaterial();
  const skyDome = new THREE.Mesh(new THREE.SphereGeometry(110, 24, 16), skyMat);
  scene.add(skyDome);

  // Real Painterly Equirectangular Skyboxes + PMREM Image-Based Lighting (IBL)
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const texLoader = new THREE.TextureLoader();

  let daySkyTex: THREE.Texture | null = null;
  let dayEnvTex: THREE.Texture | null = null;
  let cloudSkyTex: THREE.Texture | null = null;
  let cloudEnvTex: THREE.Texture | null = null;

  const refreshSkyEnvironment = (): void => {
    const useCloud = currentCrossingId === 'cloud';
    const sky = useCloud ? cloudSkyTex : daySkyTex;
    const env = useCloud ? cloudEnvTex : dayEnvTex;
    if (sky && env) {
      scene.background = sky;
      scene.environment = env;
      scene.environmentIntensity = useCloud ? 0.85 : 0.72;
      skyDome.visible = false;
    } else {
      scene.background = null;
      skyDome.visible = true;
    }
  };

  const loadSkybox = (url: string, target: 'day' | 'cloud'): void => {
    texLoader.load(
      url,
      (tex) => {
        tex.mapping = THREE.EquirectangularReflectionMapping;
        tex.colorSpace = THREE.SRGBColorSpace;
        const envRT = pmrem.fromEquirectangular(tex);
        if (target === 'day') {
          daySkyTex = tex;
          dayEnvTex = envRT.texture;
        } else {
          cloudSkyTex = tex;
          cloudEnvTex = envRT.texture;
        }
        refreshSkyEnvironment();
      },
      undefined,
      () => {
        // Fallback smoothly to procedural GLSL sky dome
      }
    );
  };
  loadSkybox('/art/skybox-day.jpg', 'day');
  loadSkybox('/art/skybox-cloud.jpg', 'cloud');

  // Volumetric-feel sunlit god-ray shafts drifting gently across the crossing
  const godRaysGroup = new THREE.Group();
  const godRayMat = new THREE.MeshBasicMaterial({
    color: 0xfff4d2,
    transparent: true,
    opacity: 0.09,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const godRayGeo = new THREE.PlaneGeometry(2.6, 22);
  for (let i = 0; i < 6; i++) {
    const ray = new THREE.Mesh(godRayGeo, godRayMat);
    ray.position.set(-4 + i * 2.1, 8.5, i * 6.5 + 4);
    ray.rotation.z = -0.34;
    ray.rotation.y = 0.25;
    godRaysGroup.add(ray);
  }
  scene.add(godRaysGroup);

  // Swaying instanced riverside reeds (160 blades, single draw call)
  const reedCount = 160;
  const reedGeo = new THREE.ConeGeometry(0.055, 0.95, 4);
  reedGeo.translate(0, 0.475, 0);
  const reedMat = new THREE.MeshStandardMaterial({ color: 0x4e8c4a, roughness: 0.85, flatShading: true });
  const reedInst = new THREE.InstancedMesh(reedGeo, reedMat, reedCount);
  const reedBaseData: Array<{ x: number; z: number; scale: number; phase: number }> = [];
  const reedDummy = new THREE.Object3D();
  for (let i = 0; i < reedCount; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const x = side * (4.7 + ((i * 1.73) % 1.4));
    const z = (i / reedCount) * 76 - 2;
    const scale = 0.65 + ((i * 0.37) % 0.75);
    const phase = i * 0.7;
    reedBaseData.push({ x, z, scale, phase });
    reedDummy.position.set(x, -0.1, z);
    reedDummy.scale.setScalar(scale);
    reedDummy.updateMatrix();
    reedInst.setMatrixAt(i, reedDummy.matrix);
  }
  reedInst.instanceMatrix.needsUpdate = true;
  scene.add(reedInst);

  // Lights
  const hemi = new THREE.HemisphereLight(0xdff5ff, 0x264844, 0.95);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xfff5db, 1.7);
  sun.position.set(10, 18, 6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.near = 2;
  sun.shadow.camera.far = 48;
  const d = 15;
  sun.shadow.camera.left = -d;
  sun.shadow.camera.right = d;
  sun.shadow.camera.top = d;
  sun.shadow.camera.bottom = -d;
  sun.shadow.bias = -0.0005;
  scene.add(sun);
  scene.add(sun.target);

  // Warm rim backlight for crisp silhouette separation
  const rimLight = new THREE.DirectionalLight(0xffe6bd, 0.45);
  rimLight.position.set(-8, 10, 14);
  scene.add(rimLight);

  // Custom GLSL Water Plane
  const waterGeo = new THREE.PlaneGeometry(90, 220, 32, 64);
  waterGeo.rotateX(-Math.PI / 2);
  const waterMat = createWaterShaderMaterial();
  const waterMesh = new THREE.Mesh(waterGeo, waterMat);
  waterMesh.position.set(0, -0.32, 60);
  scene.add(waterMesh);

  // Clouds layer (for Cloud Crossing & Endless sky tiers)
  const cloudGroup = new THREE.Group();
  const cloudMat = new THREE.MeshStandardMaterial({
    color: 0xfff8ef,
    roughness: 0.92,
    flatShading: true,
  });
  for (let i = 0; i < 28; i++) {
    const puff = new THREE.Mesh(
      new THREE.DodecahedronGeometry(1.5 + (i % 3) * 0.75, 0),
      cloudMat
    );
    puff.scale.set(2.1, 0.55, 1.4);
    puff.position.set(((i * 7.7) % 30) - 15, 5.4 + (i % 4) * 0.7, i * 4.2 - 6);
    cloudGroup.add(puff);
  }
  cloudGroup.visible = false;
  scene.add(cloudGroup);

  // Ambient drifting sakura petals / sunlit motes
  const petalGroup = new THREE.Group();
  const petalMat = new THREE.MeshBasicMaterial({
    color: BIOME_PALETTES.ford.petalColor,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.85,
  });
  const petalGeo = new THREE.PlaneGeometry(0.14, 0.09);
  const petals: AmbientPetal[] = [];
  for (let i = 0; i < 36; i++) {
    const m = new THREE.Mesh(petalGeo, petalMat);
    petalGroup.add(m);
    petals.push({
      mesh: m,
      baseX: ((i * 5.1) % 16) - 8,
      baseY: 1.2 + (i % 6) * 0.75,
      zOffset: ((i * 3.7) % 24) - 6,
      phase: i * 1.1,
      speed: 0.6 + (i % 4) * 0.2,
    });
  }
  scene.add(petalGroup);

  // World groups
  const banksGroup = new THREE.Group();
  scene.add(banksGroup);

  const stonesGroup = new THREE.Group();
  scene.add(stonesGroup);

  const vfxGroup = new THREE.Group();
  scene.add(vfxGroup);

  const runner = createRunnerMesh();
  scene.add(runner.root);

  // Procedural Limestone PBR materials
  const stoneTex = createLimestoneTextures();
  const stableMat = new THREE.MeshStandardMaterial({
    color: 0xf6f1e6,
    map: stoneTex.map,
    bumpMap: stoneTex.bumpMap,
    bumpScale: 0.04,
    roughness: 0.68,
    metalness: 0.04,
  });
  const sinkerMat = new THREE.MeshStandardMaterial({
    color: 0xc9c2b5,
    map: stoneTex.map,
    bumpMap: stoneTex.bumpMap,
    bumpScale: 0.08,
    roughness: 0.85,
  });
  const echoMat = new THREE.MeshStandardMaterial({
    color: 0xeee8f7,
    map: stoneTex.map,
    bumpMap: stoneTex.bumpMap,
    bumpScale: 0.04,
    roughness: 0.5,
  });
  const mistMat = new THREE.MeshStandardMaterial({
    color: 0xd8e4eb,
    map: stoneTex.map,
    roughness: 0.72,
  });
  const echoRingMat = new THREE.MeshBasicMaterial({ color: 0x8b5cf6, side: THREE.DoubleSide });
  const mistPuffMat = new THREE.MeshStandardMaterial({
    color: 0xf1f7fa,
    transparent: true,
    opacity: 0.75,
    roughness: 0.9,
    flatShading: true,
  });
  const pbFlagMat = new THREE.MeshBasicMaterial({ color: 0xffc83d, side: THREE.DoubleSide });
  const wetCollarMat = new THREE.MeshStandardMaterial({
    color: 0x35484f,
    roughness: 0.3,
    metalness: 0.12,
  });
  const crackMat = new THREE.MeshBasicMaterial({ color: 0x2c2925 });
  const mossTuftMat = new THREE.MeshStandardMaterial({ color: 0x3f8549, roughness: 0.82, flatShading: true });
  const sakuraMat = new THREE.MeshStandardMaterial({ color: 0xf7b2c4, roughness: 0.78, flatShading: true });
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c4433, roughness: 0.9, flatShading: true });
  const toriiMat = new THREE.MeshStandardMaterial({ color: 0xd94832, roughness: 0.45, metalness: 0.05 });
  const toriiCapMat = new THREE.MeshStandardMaterial({ color: 0x22262e, roughness: 0.6 });
  const shortcutRingMat = new THREE.MeshBasicMaterial({ color: 0xffba52, side: THREE.DoubleSide });
  const leapChevronMat = new THREE.MeshBasicMaterial({
    color: 0xffe07d,
    transparent: true,
    opacity: 0.9,
    side: THREE.DoubleSide,
  });
  const grassMat = new THREE.MeshStandardMaterial({ color: 0x4b8749, roughness: 0.88, flatShading: true });
  const concreteMat = new THREE.MeshStandardMaterial({
    color: 0xddd6c9,
    map: stoneTex.map,
    roughness: 0.78,
  });
  const mountainMat = new THREE.MeshStandardMaterial({
    color: 0x5f8596,
    roughness: 0.95,
    flatShading: true,
  });
  const lanternGlowMat = new THREE.MeshBasicMaterial({ color: 0xffdd88 });

  const stoneVisuals = new Map<number, StoneVisual>();
  const rings: ExpandingRing[] = [];
  const particles: SplashParticle[] = [];

  let currentCrossingId: CrossingId = 'endless';
  let currentPbStoneIndex = 0;
  let syncedStoneCount = 0;
  let elapsedRenderTime = 0;
  let lanternTrailTimer = 0;
  let shakeIntensity = 0;
  let camX = 0;
  let camY = 9.5;
  let camZ = -7.5;

  const sharedParticleGeo = new THREE.DodecahedronGeometry(0.13, 0);
  const sharedSkyParticleGeo = new THREE.DodecahedronGeometry(0.22, 0);

  const clearGroup = (g: THREE.Group, disposeChildren = false): void => {
    while (g.children.length > 0) {
      const child = g.children[0];
      g.remove(child);
      if (disposeChildren) {
        child.traverse((obj) => {
          const mesh = obj as THREE.Mesh;
          if (mesh.isMesh && mesh.geometry) {
            mesh.geometry.dispose();
          }
        });
      }
    }
  };

  const addTree = (parent: THREE.Group, x: number, y: number, z: number, isSakura: boolean): void => {
    const tree = new THREE.Group();
    tree.position.set(x, y, z);

    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.2, 1.5, 6), trunkMat);
    trunk.position.y = 0.75;
    trunk.castShadow = true;
    tree.add(trunk);

    const canopyMat = isSakura ? sakuraMat : mossTuftMat;
    const c1 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.95, 0), canopyMat);
    c1.position.set(0, 1.85, 0);
    c1.scale.set(1.15, 0.85, 1.15);
    c1.castShadow = true;
    tree.add(c1);

    const c2 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.68, 0), canopyMat);
    c2.position.set(0.45, 1.55, 0.2);
    c2.castShadow = true;
    tree.add(c2);

    parent.add(tree);
  };

  const addToriiGate = (parent: THREE.Group, x: number, y: number, z: number): void => {
    const gate = new THREE.Group();
    gate.position.set(x, y, z);

    for (const px of [-1.45, 1.45]) {
      const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.17, 3.2, 8), toriiMat);
      pillar.position.set(px, 1.6, 0);
      pillar.castShadow = true;
      gate.add(pillar);

      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 0.35, 8), toriiCapMat);
      base.position.set(px, 0.18, 0);
      gate.add(base);
    }

    // Lower crossbeam (nuki)
    const lower = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.18, 0.22), toriiMat);
    lower.position.set(0, 2.55, 0);
    lower.castShadow = true;
    gate.add(lower);

    // Upper curved lintel (kasagi)
    const upper = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.26, 0.32), toriiMat);
    upper.position.set(0, 3.15, 0);
    upper.castShadow = true;
    gate.add(upper);

    const cap = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.12, 0.38), toriiCapMat);
    cap.position.set(0, 3.32, 0);
    gate.add(cap);

    parent.add(gate);
  };

  const buildBanks = (graph: CrossingGraph, crossingId: CrossingId): void => {
    clearGroup(banksGroup);
    const startY = crossingId === 'cloud' ? 10 : 0;

    // Starting bank platform
    const startBank = new THREE.Mesh(new THREE.BoxGeometry(10, 1.2, 4.4), grassMat);
    startBank.position.set(0, startY - 0.6, -1.8);
    startBank.receiveShadow = true;
    banksGroup.add(startBank);

    const startLip = new THREE.Mesh(new THREE.BoxGeometry(10, 0.24, 0.75), concreteMat);
    startLip.position.set(0, startY - 0.04, 0.25);
    startLip.receiveShadow = true;
    banksGroup.add(startLip);

    // Decorative riverside embankments, stylized trees, and distant mountain silhouettes
    if (crossingId !== 'cloud') {
      const isEndless = crossingId === 'endless' || crossingId === 'daily';
      const bankLen = isEndless ? 160 : graph.finishZ + 14;
      for (const side of [-1, 1]) {
        const slope = new THREE.Mesh(new THREE.BoxGeometry(9, 2.6, bankLen), grassMat);
        slope.position.set(side * 9.8, startY + 0.45, bankLen * 0.45 - 4);
        slope.rotation.z = side * 0.22;
        slope.receiveShadow = true;
        banksGroup.add(slope);

        const curb = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.55, bankLen), concreteMat);
        curb.position.set(side * 5.2, startY - 0.14, bankLen * 0.45 - 4);
        curb.receiveShadow = true;
        banksGroup.add(curb);

        for (let z = 3; z < Math.min(bankLen - 6, 72); z += 7.5) {
          addTree(
            banksGroup,
            side * (6.7 + (z % 2) * 0.9),
            startY + 0.55,
            z,
            (z + side) % 3 === 0
          );
        }
      }

      // Distant scenic mountain silhouettes on the far horizon
      for (let m = -2; m <= 2; m++) {
        const peak = new THREE.Mesh(
          new THREE.ConeGeometry(9 + Math.abs(m) * 2.2, 13 + (2 - Math.abs(m)) * 4.5, 6),
          mountainMat
        );
        peak.position.set(m * 13, startY + 4.2, isEndless ? 88 : graph.finishZ + 24);
        banksGroup.add(peak);
      }
    }

    // Finish bank + iconic stairs + Torii gate & warm lanterns
    if (crossingId !== 'endless' && crossingId !== 'daily') {
      const fz = graph.finishZ;
      const fy = graph.finishY;
      const farBank = new THREE.Mesh(new THREE.BoxGeometry(13, 1.5, 9), grassMat);
      farBank.position.set(0, fy - 0.7, fz + 3.6);
      farBank.receiveShadow = true;
      banksGroup.add(farBank);

      for (let step = 0; step < 6; step++) {
        const stair = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.24, 0.68), concreteMat);
        stair.position.set(0, fy + step * 0.22, fz + 0.4 + step * 0.58);
        stair.castShadow = true;
        stair.receiveShadow = true;
        banksGroup.add(stair);
      }

      // Iconic Torii gate framing the top of the finish stairs!
      addToriiGate(banksGroup, 0, fy + 1.32, fz + 4.1);

      // Warm stone shrine lanterns flanking the stairs
      for (const lx of [-1.85, 1.85]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 1.3, 6), concreteMat);
        post.position.set(lx, fy + 0.65, fz + 0.5);
        post.castShadow = true;
        const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.36, 0.36), lanternGlowMat);
        lamp.position.set(lx, fy + 1.42, fz + 0.5);
        const roof = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.28, 4), toriiCapMat);
        roof.rotation.y = Math.PI / 4;
        roof.position.set(lx, fy + 1.72, fz + 0.5);
        banksGroup.add(post, lamp, roof);
      }
    }
  };

  const buildStoneVisual = (node: StoneNode, allById: Map<number, StoneNode>): StoneVisual => {
    const group = new THREE.Group();
    group.position.set(node.x, node.y, node.z);

    const segments = node.type === 'sinker' ? 7 : 12;
    const height = node.isShortcut ? 0.36 : 0.44;
    const mat =
      node.type === 'sinker'
        ? sinkerMat
        : node.type === 'echo'
          ? echoMat
          : node.type === 'mist'
            ? mistMat
            : stableMat;

    // Beveled top cap + sculpted stone body
    const topCap = new THREE.Mesh(
      new THREE.CylinderGeometry(node.radius * 0.96, node.radius * 1.02, 0.08, segments),
      mat
    );
    topCap.position.y = -0.04;
    topCap.castShadow = true;
    topCap.receiveShadow = true;
    group.add(topCap);

    const baseMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(node.radius * 1.02, node.radius * 0.9, height - 0.08, segments),
      mat
    );
    baseMesh.position.y = -0.08 - (height - 0.08) * 0.5;
    baseMesh.castShadow = true;
    baseMesh.receiveShadow = true;
    group.add(baseMesh);

    // Dark wet-waterline collar (or glowing sky-rune underside on Cloud Crossing)
    const wetCollar = new THREE.Mesh(
      new THREE.CylinderGeometry(node.radius * 1.04, node.radius * 1.09, 0.13, segments),
      currentCrossingId === 'cloud' || node.y > 4 ? lanternGlowMat : wetCollarMat
    );
    wetCollar.position.y = -height + 0.05;
    group.add(wetCollar);

    // Subtle animated foam ring hugging river stones
    let foamRing: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial> | null = null;
    if (currentCrossingId !== 'cloud' && node.y < 2) {
      const fGeo = new THREE.RingGeometry(node.radius * 1.04, node.radius * 1.24, 24);
      fGeo.rotateX(-Math.PI / 2);
      const fMat = new THREE.MeshBasicMaterial({
        color: 0xeaf9fc,
        transparent: true,
        opacity: 0.48,
        depthWrite: false,
      });
      foamRing = new THREE.Mesh(fGeo, fMat);
      foamRing.position.y = -0.26;
      group.add(foamRing);
    }

    // Distinct shape tells per stone type (Design Law #2: Shape before color)
    if (node.type === 'sinker') {
      const crack1 = new THREE.Mesh(new THREE.BoxGeometry(node.radius * 1.4, 0.025, 0.055), crackMat);
      crack1.position.set(0, 0.012, 0);
      crack1.rotation.y = 0.55;
      const crack2 = new THREE.Mesh(new THREE.BoxGeometry(node.radius * 1.1, 0.025, 0.045), crackMat);
      crack2.position.set(0.08, 0.012, -0.05);
      crack2.rotation.y = -0.85;
      group.add(crack1, crack2);
    } else if (node.type === 'echo') {
      const outer = new THREE.Mesh(
        new THREE.RingGeometry(node.radius * 1.04, node.radius * 1.18, 24),
        echoRingMat
      );
      outer.rotation.x = -Math.PI / 2;
      outer.position.y = 0.02;
      group.add(outer);
    } else if (node.type === 'mist') {
      for (let m = 0; m < 5; m++) {
        const ang = (m / 5) * Math.PI * 2;
        const puff = new THREE.Mesh(new THREE.DodecahedronGeometry(0.16, 0), mistPuffMat);
        puff.scale.set(1.4, 0.5, 1.4);
        puff.position.set(
          Math.cos(ang) * (node.radius * 0.85),
          0.08,
          Math.sin(ang) * (node.radius * 0.85)
        );
        group.add(puff);
      }
    }

    // Torii Milestone Gate straddling every 25th stone in Endless Ascent / Daily River!
    if ((currentCrossingId === 'endless' || currentCrossingId === 'daily') && (node.index + 1) % 25 === 0) {
      addToriiGate(group, 0, 0.02, 0.25);
    }

    // Glowing 3D Personal Best Flag planted beside the PB stone!
    if (
      (currentCrossingId === 'endless' || currentCrossingId === 'daily') &&
      currentPbStoneIndex > 0 &&
      node.index === currentPbStoneIndex - 1
    ) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 1.85, 6), concreteMat);
      pole.position.set(node.radius + 0.32, 0.85, 0);
      const banner = new THREE.Mesh(new THREE.PlaneGeometry(0.65, 0.34), pbFlagMat);
      banner.position.set(node.radius + 0.65, 1.52, 0);
      group.add(pole, banner);
    }

    if (node.isShortcut) {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(node.radius * 1.06, node.radius * 1.22, 24),
        shortcutRingMat
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.025;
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

    // Top glyph decal — rotated +PI around Y so glyphs face right-side-up toward the camera
    const glyphGeo = new THREE.PlaneGeometry(node.radius * 1.48, node.radius * 1.48);
    glyphGeo.rotateX(-Math.PI / 2);
    glyphGeo.rotateY(Math.PI);
    const glyphMat = new THREE.MeshBasicMaterial({
      map: getGlyphTexture('?', 'neutral'),
      transparent: true,
      depthWrite: false,
    });
    const glyphMesh = new THREE.Mesh(glyphGeo, glyphMat);
    glyphMesh.position.y = 0.035;
    group.add(glyphMesh);

    stonesGroup.add(group);
    return {
      node,
      group,
      glyphMesh,
      foamRing,
      baseY: node.y,
      dipOffset: 0,
      revealPop: 0,
      wasMistVeiled: node.type === 'mist',
      lastGlyphKey: '',
    };
  };

  const applyBiomePalette = (crossingId: CrossingId): void => {
    const pal =
      crossingId === 'cloud'
        ? BIOME_PALETTES.cloud
        : crossingId === 'spillway'
          ? BIOME_PALETTES.spillway
          : BIOME_PALETTES.ford;

    skyMat.uniforms.uZenithColor.value.setHex(pal.zenith);
    skyMat.uniforms.uHorizonColor.value.setHex(pal.horizon);
    skyMat.uniforms.uSunColor.value.setHex(pal.sun);

    waterMat.uniforms.uDeepColor.value.setHex(pal.deepWater);
    waterMat.uniforms.uShallowColor.value.setHex(pal.shallowWater);
    waterMat.uniforms.uSkyColor.value.setHex(pal.horizon);
    waterMat.uniforms.uSunColor.value.setHex(pal.sun);
    waterMat.uniforms.uFlowSpeed.value = pal.flowSpeed;

    scene.fog = new THREE.Fog(pal.fog, 24, 64);
    sun.color.setHex(pal.sun);
    sun.intensity = pal.sunIntensity;
    petalMat.color.setHex(pal.petalColor);
    waterMesh.visible = crossingId !== 'cloud';
    reedInst.visible = crossingId !== 'cloud';
    cloudGroup.visible = crossingId === 'cloud';
    refreshSkyEnvironment();
  };

  const syncCrossing = (graph: CrossingGraph, crossingId: CrossingId, pbStoneIndex = 0): void => {
    currentCrossingId = crossingId;
    currentPbStoneIndex = pbStoneIndex;
    for (const sv of stoneVisuals.values()) {
      sv.glyphMesh.material.dispose();
      sv.foamRing?.material.dispose();
    }
    clearGroup(stonesGroup, true);
    stoneVisuals.clear();
    syncedStoneCount = graph.stones.length;

    const allById = new Map(graph.stones.map((s) => [s.id, s]));
    for (const stone of graph.stones) {
      stoneVisuals.set(stone.id, buildStoneVisual(stone, allById));
    }

    buildBanks(graph, crossingId);
    applyBiomePalette(crossingId);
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
    const color = isSky ? 0xfff8ef : 0xe4fbff;
    spawnRing(x, y, z, color, isSky ? 3.2 : 2.6, 0.65);
    const count = isSky ? 12 : 16;
    const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.5 });
    const geo = isSky ? sharedSkyParticleGeo : sharedParticleGeo;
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

  const spawnVictoryCelebration = (x: number, y: number, z: number, dryshod: boolean): void => {
    spawnRing(x, y, z, dryshod ? 0xffdd66 : 0xffffff, 4.4, 0.85);
    spawnRing(x, y + 0.08, z, 0xff9eb5, 3.2, 0.7);
    spawnRing(x, y + 0.16, z, 0x27c4d4, 2.2, 0.55);

    const colors = [0xffd166, 0xff9eb5, 0xfff8ef, 0x27c4d4, 0xff7b54];
    for (let i = 0; i < 42; i++) {
      const ang = (i / 42) * Math.PI * 2 + Math.random() * 0.4;
      const spd = 1.6 + Math.random() * 4.2;
      const mat = new THREE.MeshBasicMaterial({ color: colors[i % colors.length] });
      const m = new THREE.Mesh(sharedParticleGeo, mat);
      m.position.set(x, y + 0.25, z);
      vfxGroup.add(m);
      particles.push({
        mesh: m,
        vx: Math.cos(ang) * spd,
        vy: 4.4 + Math.random() * 4.6,
        vz: Math.sin(ang) * spd,
        age: 0,
        maxAge: 1.05 + Math.random() * 0.55,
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
    waterMat.uniforms.uTime.value = elapsedRenderTime;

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

    // Endless / Daily altitude sky/cloud blending + hide river water cleanly once high in Cloud Gorge
    if (currentCrossingId === 'endless' || currentCrossingId === 'daily') {
      const skyBlend = Math.min(1, Math.max(0, (state.playerY - 1.5) / 8.5));
      cloudGroup.visible = skyBlend > 0.25;
      waterMesh.visible = skyBlend < 0.85;
      reedInst.visible = skyBlend < 0.55;
      const zA = new THREE.Color(BIOME_PALETTES.ford.zenith);
      const zB = new THREE.Color(BIOME_PALETTES.cloud.zenith);
      const hA = new THREE.Color(BIOME_PALETTES.ford.horizon);
      const hB = new THREE.Color(BIOME_PALETTES.cloud.horizon);
      skyMat.uniforms.uZenithColor.value.copy(zA.lerp(zB, skyBlend));
      skyMat.uniforms.uHorizonColor.value.copy(hA.lerp(hB, skyBlend));
      if (scene.fog instanceof THREE.Fog) scene.fog.color.copy(skyMat.uniforms.uHorizonColor.value);
    }

    // Process sim events for VFX & shake
    for (const ev of events) {
      if (ev.type === 'LAND') {
        const sv = stoneVisuals.get(ev.stoneId);
        if (sv) {
          sv.dipOffset = -0.14;
          spawnRing(sv.node.x, sv.node.y, sv.node.z, ev.isShortcut ? 0xffdd88 : 0xeafbff, 1.9, 0.45);
        }
      } else if (ev.type === 'ECHO_BOUNCE') {
        runner.triggerEchoHop();
        const sv = stoneVisuals.get(ev.stoneId);
        if (sv) {
          sv.dipOffset = -0.16;
          spawnRing(sv.node.x, sv.node.y, sv.node.z, 0x8b5cf6, 2.3, 0.45);
        }
      } else if (ev.type === 'MILESTONE_GATE') {
        if (!reducedMotion) shakeIntensity = Math.max(shakeIntensity, 0.14);
        spawnVictoryCelebration(ev.x, ev.y + 0.4, ev.z, true);
      } else if (ev.type === 'WOBBLE_START') {
        if (!reducedMotion) shakeIntensity = Math.max(shakeIntensity, 0.14);
        const sv = stoneVisuals.get(ev.stoneId);
        if (sv) spawnRing(sv.node.x, sv.node.y, sv.node.z, 0xf59e0b, 1.7, 0.4);
      } else if (ev.type === 'COMPOSED_SAVE') {
        const sv = stoneVisuals.get(ev.stoneId);
        if (sv) spawnRing(sv.node.x, sv.node.y, sv.node.z, 0xffffff, 2.4, 0.48);
      } else if (ev.type === 'SPLASH') {
        if (!reducedMotion) shakeIntensity = Math.max(shakeIntensity, 0.28);
        spawnSplashPlume(ev.x, ev.y, ev.z, ev.isSky);
      } else if (ev.type === 'VICTORY_LAND') {
        if (!reducedMotion) shakeIntensity = Math.max(shakeIntensity, 0.16);
        spawnVictoryCelebration(ev.x, ev.y, ev.z, ev.dryshod);
      }
    }

    // Update stone visuals, live glyphs, sinker drop, foam pulse, and floating bob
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
          ? Math.sin(elapsedRenderTime * 2.2 + sv.node.id * 0.9) * 0.08
          : 0;

      sv.group.position.y = sv.baseY + sv.dipOffset + sinkY + floatBob;
      sv.group.rotation.z = rotZ;

      if (sv.foamRing) {
        const pulse = 1 + Math.sin(elapsedRenderTime * 2.6 + sv.node.id) * 0.06;
        sv.foamRing.scale.set(pulse, pulse, 1);
        sv.foamRing.material.opacity = 0.36 + Math.sin(elapsedRenderTime * 2.6 + sv.node.id) * 0.12;
      }

      const isCurrentStone = sv.node.id === state.currentStoneId;
      const isNextStone = activeNextIds.has(sv.node.id);
      const isMistVeiled = sv.node.type === 'mist' && !isNextStone && !isCurrentStone && sv.node.index > (state.stonesCrossed - 1);

      // Mist reveal pop: crisp dispersing mist ring + glyph scale-pop the instant ? reveals!
      if (sv.wasMistVeiled && !isMistVeiled) {
        sv.wasMistVeiled = false;
        sv.revealPop = 1.0;
        spawnRing(sv.node.x, sv.node.y + 0.06, sv.node.z, 0xe2f1f8, 2.2, 0.42);
      }
      if (sv.revealPop > 0) {
        sv.revealPop = Math.max(0, sv.revealPop - dt * 4.5);
        const popScale = 1 + Math.sin(sv.revealPop * Math.PI) * 0.28;
        sv.glyphMesh.scale.set(popScale, popScale, 1);
      } else {
        sv.glyphMesh.scale.set(1, 1, 1);
      }

      const label = isMistVeiled ? '?' : getGlyph(sv.node.slot);
      let accent: GlyphAccent = 'neutral';
      if (isMistVeiled) {
        accent = 'mist';
      } else if (sv.node.type === 'echo' && state.mode !== 'twister' && (!isCurrentStone || state.echoRemaining > 0)) {
        accent = 'echo';
      } else if (isNextStone) {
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

    // Keep water plane & sky dome centered around player
    if (waterMesh.visible) {
      waterMesh.position.z = state.playerZ + 40;
    }

    if (cloudGroup.visible) {
      cloudGroup.position.z = Math.floor(state.playerZ / 16) * 16;
      for (let i = 0; i < cloudGroup.children.length; i++) {
        cloudGroup.children[i].position.x += Math.sin(elapsedRenderTime * 0.4 + i) * dt * 0.12;
      }
    }

    // Drift ambient sakura petals / sunlight motes lazily across the river
    for (const p of petals) {
      const t = elapsedRenderTime * p.speed + p.phase;
      p.mesh.position.set(
        p.baseX + Math.sin(t) * 1.4,
        state.playerY + p.baseY + Math.cos(t * 0.8) * 0.45,
        state.playerZ + p.zOffset
      );
      p.mesh.rotation.set(t * 1.4, t * 0.9, t * 0.6);
    }

    // Gently sway riverside reeds and drift sunlit god-rays
    if (reedInst.visible) {
      for (let i = 0; i < reedCount; i++) {
        const rd = reedBaseData[i];
        reedDummy.position.set(rd.x, -0.1, rd.z);
        reedDummy.rotation.set(
          Math.sin(elapsedRenderTime * 2.1 + rd.phase) * 0.14,
          rd.phase,
          Math.cos(elapsedRenderTime * 1.7 + rd.phase) * 0.12
        );
        reedDummy.scale.setScalar(rd.scale);
        reedDummy.updateMatrix();
        reedInst.setMatrixAt(i, reedDummy.matrix);
      }
      reedInst.instanceMatrix.needsUpdate = true;
    }

    godRaysGroup.position.set(0, state.playerY, state.playerZ * 0.85);
    godRayMat.opacity = 0.065 + Math.sin(elapsedRenderTime * 0.8) * 0.025;

    // Update runner
    runner.update(state, stonesById, dt);

    // Glowing lantern mote trail in Cloud Gorge / high sky altitude or during Flow ×3+
    const inSky = currentCrossingId === 'cloud' || state.playerY > 4.5;
    if (
      !reducedMotion &&
      (inSky || state.flowMultiplier >= 3) &&
      (state.playerState === 'Airborne' || state.playerState === 'Grounded' || state.playerState === 'Cleared')
    ) {
      lanternTrailTimer += dt;
      const emitInterval = state.flowMultiplier >= 4 ? 0.045 : 0.075;
      if (lanternTrailTimer >= emitInterval) {
        lanternTrailTimer = 0;
        const glowColor = inSky ? 0xffd573 : 0x7ce8f5;
        const m = new THREE.Mesh(
          sharedParticleGeo,
          new THREE.MeshBasicMaterial({ color: glowColor, transparent: true, opacity: 0.9 })
        );
        m.scale.setScalar(0.55);
        m.position.set(
          state.playerX + (Math.random() - 0.5) * 0.45,
          state.playerY + 0.35 + Math.random() * 0.45,
          state.playerZ - 0.25
        );
        vfxGroup.add(m);
        particles.push({
          mesh: m,
          vx: (Math.random() - 0.5) * 0.5,
          vy: 0.7 + Math.random() * 0.6,
          vz: -0.6 - Math.random() * 0.5,
          age: 0,
          maxAge: 0.65 + Math.random() * 0.25,
        });
      }
    }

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

    // Update splash/celebration particles (dispose per-particle material on expiry)
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.age += dt;
      if (p.age >= p.maxAge) {
        vfxGroup.remove(p.mesh);
        if (!Array.isArray(p.mesh.material)) {
          p.mesh.material.dispose();
        }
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

    // Smooth 3/4 camera leading ahead of runner — swoops into cinematic Torii orbit on Cleared!
    const isPortrait = camera.aspect < 1;
    let targetCamX: number;
    let targetCamY: number;
    let targetCamZ: number;
    let lookX = state.playerX * 0.35;
    let lookY = state.playerY + (isPortrait ? -0.4 : 0.3);
    let lookZ = state.playerZ + (isPortrait ? 3.2 : 3.6);

    if (state.playerState === 'Cleared') {
      const orbit = Math.min(0.65, state.clearTimer * 0.32);
      const radius = isPortrait ? 9.6 : 7.8;
      targetCamX = Math.sin(orbit) * radius + 1.2;
      targetCamY = state.playerY + (isPortrait ? 4.4 : 3.4);
      targetCamZ = state.playerZ - Math.cos(orbit) * radius;
      lookX = 0;
      lookY = state.playerY + 1.25;
      lookZ = state.playerZ + 0.6;
    } else {
      const leadZ = state.playerZ + (isPortrait ? 1.8 : 2.2);
      targetCamX = state.playerX * 0.45 + (isPortrait ? 1.4 : 2.2);
      targetCamY = state.playerY + (isPortrait ? 10.6 : 9.4);
      targetCamZ = leadZ - (isPortrait ? 10.2 : 9.2);
      lookZ = leadZ + 1.4;
    }

    const dampZ = 1 - Math.exp(-(state.playerState === 'Cleared' ? 3.8 : 6.5) * dt);
    const dampX = 1 - Math.exp(-4.0 * dt);
    camX += (targetCamX - camX) * dampX;
    camY += (targetCamY - camY) * dampZ;
    camZ += (targetCamZ - camZ) * dampZ;

    shakeIntensity = Math.max(0, shakeIntensity - dt * 1.4);
    const sx = reducedMotion ? 0 : (Math.random() - 0.5) * shakeIntensity;
    const sy = reducedMotion ? 0 : (Math.random() - 0.5) * shakeIntensity;

    camera.position.set(camX + sx, camY + sy, camZ);
    camera.lookAt(lookX, lookY, lookZ);
    skyDome.position.copy(camera.position);

    // Follow player with shadow light
    sun.position.set(state.playerX + 10, state.playerY + 18, state.playerZ + 6);
    sun.target.position.set(state.playerX, state.playerY, state.playerZ + 4);

    composer.render();
  };

  const resize = (): void => {
    const w = Math.max(1, window.visualViewport?.width ?? window.innerWidth);
    const h = Math.max(1, window.visualViewport?.height ?? window.innerHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    camera.aspect = w / h;
    camera.fov = camera.aspect < 1 ? 44 : 34;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
    composer.setSize(w, h);
    bloomPass.resolution.set(w, h);
  };

  resize();

  return {
    syncCrossing,
    render,
    resize,
    dispose: () => {
      disposeGlyphTextures();
      stoneTex.map.dispose();
      stoneTex.bumpMap.dispose();
      pmrem.dispose();
      daySkyTex?.dispose();
      dayEnvTex?.dispose();
      cloudSkyTex?.dispose();
      cloudEnvTex?.dispose();
      composer.dispose();
      renderer.dispose();
    },
  };
}
