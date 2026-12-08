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
import { getScarfPalette, type ScarfPaletteId } from '../sim/goals';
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
  setDailyLeaderStone(stoneIndex: number): void;
  setScarfPalette(paletteId: ScarfPaletteId): void;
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
  glyphMesh2: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial> | null;
  glyphMesh3: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial> | null;
  lanternOrb: THREE.Group | null;
  lanternCollected: boolean;
  foamRing: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial> | null;
  baseY: number;
  dipOffset: number;
  revealPop: number;
  wasMistVeiled: boolean;
  lastGlyphKey: string;
  lastGlyphKey2: string;
  lastGlyphKey3: string;
  /** Bridge only: floating, never-occluded row of the 3 sequence glyphs shown while standing on the slab. */
  bridgeRibbon: THREE.Sprite[] | null;
  lastRibbonKey: string;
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
  sharedMat?: boolean;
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

  // Smooth cross-faded painterly skybox spheres (eliminates 1-frame skybox snap across biomes)
  const daySkyMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
  const daySkySphere = new THREE.Mesh(new THREE.SphereGeometry(108, 32, 20), daySkyMat);
  daySkySphere.visible = false;
  scene.add(daySkySphere);

  const cloudSkyMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    side: THREE.BackSide,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    fog: false,
  });
  const cloudSkySphere = new THREE.Mesh(new THREE.SphereGeometry(104, 32, 20), cloudSkyMat);
  cloudSkySphere.visible = false;
  scene.add(cloudSkySphere);

  // Real Painterly Equirectangular Skyboxes + PMREM Image-Based Lighting (IBL)
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const texLoader = new THREE.TextureLoader();

  let daySkyTex: THREE.Texture | null = null;
  let dayEnvTex: THREE.Texture | null = null;
  let cloudSkyTex: THREE.Texture | null = null;
  let cloudEnvTex: THREE.Texture | null = null;
  let skyboxIsCloud = false;
  let smoothSkyBlend = 0;
  let smoothBiomeProgress = 0;

  const refreshSkyEnvironment = (forceCloud?: boolean): void => {
    const useCloud = forceCloud ?? currentCrossingId === 'cloud';
    skyboxIsCloud = useCloud;
    const env = useCloud ? cloudEnvTex : dayEnvTex;
    if (daySkyTex) {
      daySkyMat.map = daySkyTex;
      daySkyMat.needsUpdate = true;
      daySkySphere.visible = true;
    }
    if (cloudSkyTex) {
      cloudSkyMat.map = cloudSkyTex;
      cloudSkyMat.needsUpdate = true;
      cloudSkySphere.visible = true;
      if (currentCrossingId === 'cloud') {
        cloudSkyMat.opacity = 1;
      }
    }
    if (env) {
      scene.environment = env;
      scene.environmentIntensity = useCloud ? 0.85 : 0.72;
    }
    if (daySkyTex || cloudSkyTex) {
      scene.background = null;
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
  loadSkybox('./art/skybox-day.jpg', 'day');
  loadSkybox('./art/skybox-cloud.jpg', 'cloud');

  // Volumetric-feel sunlit god-ray shafts with soft feathered alpha-gradient (no hard quad edges)
  const godRaysGroup = new THREE.Group();
  const makeGodRayAlphaMap = (): THREE.CanvasTexture => {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 128;
    const g = c.getContext('2d')!;
    const img = g.createImageData(64, 128);
    for (let y = 0; y < 128; y++) {
      const ny = y / 127;
      // Soft vertical fade at both top and bottom ends
      const vy = Math.sin(Math.PI * ny);
      const vySoft = vy * vy;
      for (let x = 0; x < 64; x++) {
        const nx = (x / 63) * 2 - 1; // -1..1
        // Smooth bell curve across width so edges fade smoothly to 0
        const vx = Math.max(0, 1 - nx * nx);
        const a = Math.round(255 * vx * vx * vySoft);
        const idx = (y * 64 + x) * 4;
        img.data[idx] = a;
        img.data[idx + 1] = a;
        img.data[idx + 2] = a;
        img.data[idx + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
    const tex = new THREE.CanvasTexture(c);
    tex.needsUpdate = true;
    return tex;
  };
  const godRayAlpha = makeGodRayAlphaMap();
  const godRayMat = new THREE.MeshBasicMaterial({
    color: 0xfff4d2,
    alphaMap: godRayAlpha,
    transparent: true,
    opacity: 0.14,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const godRayGeo = new THREE.PlaneGeometry(3.2, 22);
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

  // Sea-of-clouds floor strictly BELOW the stepping stones (never obstructs camera or stones!)
  const cloudGroup = new THREE.Group();
  const cloudMat = new THREE.MeshStandardMaterial({
    color: 0xfff8ef,
    roughness: 0.92,
    flatShading: true,
    transparent: true,
    opacity: 0,
  });
  const cloudPuffs: Array<{ mesh: THREE.Mesh; baseX: number; baseY: number; zOffset: number; phase: number }> = [];
  for (let i = 0; i < 28; i++) {
    const puff = new THREE.Mesh(
      new THREE.DodecahedronGeometry(1.4 + (i % 3) * 0.65, 0),
      cloudMat
    );
    puff.scale.set(2.3, 0.48, 1.5);
    const side = i % 2 === 0 ? 1 : -1;
    // Keep center stone corridor clear; lower sea-of-clouds sits 4.2m–6.4m beneath stones
    const xPos = i % 3 === 0 ? ((i * 5.3) % 10) - 5 : side * (6.2 + ((i * 2.9) % 10));
    const yPos = i % 3 === 0 ? -4.8 - (i % 3) * 0.6 : -3.4 - (i % 4) * 0.65;
    const zOff = i * 4.2 - 12;
    puff.position.set(xPos, yPos, zOff);
    cloudGroup.add(puff);
    cloudPuffs.push({ mesh: puff, baseX: xPos, baseY: yPos, zOffset: zOff, phase: i * 0.65 });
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

  // Sweeping Chasing Current wave (activates after Stone 25 in Endless & Daily)
  const chasingWaveGroup = new THREE.Group();
  const waveCrestMat = new THREE.MeshStandardMaterial({
    color: 0xe6fbff,
    roughness: 0.35,
    transparent: true,
    opacity: 0.9,
    flatShading: true,
  });
  const waveBodyMat = new THREE.MeshBasicMaterial({
    color: 0x2ec4d6,
    transparent: true,
    opacity: 0.48,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const waveSheet = new THREE.Mesh(new THREE.PlaneGeometry(10.5, 1.35), waveBodyMat);
  waveSheet.position.set(0, 0.25, 0);
  chasingWaveGroup.add(waveSheet);
  for (let i = 0; i < 11; i++) {
    const crest = new THREE.Mesh(new THREE.DodecahedronGeometry(0.45 + (i % 3) * 0.14, 0), waveCrestMat);
    crest.scale.set(1.35, 0.72, 1.15);
    crest.position.set(-4.5 + i * 0.9, 0.28 + (i % 2) * 0.12, (i % 3) * 0.14);
    chasingWaveGroup.add(crest);
  }
  chasingWaveGroup.visible = false;
  scene.add(chasingWaveGroup);

  let activeTrailHex = 0x7ce8f5;
  const runner = createRunnerMesh();
  runner.loadCustomGlb('./models/tobi-runner.glb');
  scene.add(runner.root);

  const setScarfPalette = (paletteId: ScarfPaletteId): void => {
    const pal = getScarfPalette(paletteId);
    activeTrailHex = pal.trailHex;
    runner.setScarfColor(pal.scarfHex);
  };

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
    color: 0x5c8090,
    roughness: 0.95,
    flatShading: true,
  });
  const mountainFarMat = new THREE.MeshStandardMaterial({
    color: 0x8aa8b8,
    roughness: 0.98,
    flatShading: true,
  });
  const cliffRockMat = new THREE.MeshStandardMaterial({
    color: 0x5b676e,
    roughness: 0.92,
    flatShading: true,
  });
  const boulderMat = new THREE.MeshStandardMaterial({
    color: 0x6f7c80,
    roughness: 0.88,
    flatShading: true,
  });
  const woodDeckMat = new THREE.MeshStandardMaterial({
    color: 0x6e4b34,
    roughness: 0.85,
  });
  const waterfallMat = new THREE.MeshBasicMaterial({
    color: 0xdff8ff,
    transparent: true,
    opacity: 0.62,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const paperLanternMat = new THREE.MeshBasicMaterial({ color: 0xffd275 });
  const lanternGlowMat = new THREE.MeshBasicMaterial({ color: 0xffdd88 });

  const stoneVisuals = new Map<number, StoneVisual>();
  const milestoneGates: Array<{ z: number; mats: THREE.MeshStandardMaterial[] }> = [];
  const rings: ExpandingRing[] = [];
  const particles: SplashParticle[] = [];

  let currentCrossingId: CrossingId = 'endless';
  let currentPbStoneIndex = 0;
  let currentDailyLeaderStone = 0;
  let syncedStoneCount = 0;

  // Daily River #1 Leader Beacon (royal violet & gold lantern flag planted opposite the PB flag)
  const dailyLeaderBeacon = new THREE.Group();
  const dlPoleMat = new THREE.MeshStandardMaterial({ color: 0x4c1d95, roughness: 0.45, metalness: 0.25 });
  const dlBannerMat = new THREE.MeshBasicMaterial({ color: 0x9333ea, side: THREE.DoubleSide });
  const dlOrbMat = new THREE.MeshBasicMaterial({ color: 0xfde047 });
  const dlPole = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.042, 2.0, 6), dlPoleMat);
  dlPole.position.y = 0.95;
  const dlBanner = new THREE.Mesh(new THREE.PlaneGeometry(0.72, 0.36), dlBannerMat);
  dlBanner.position.set(-0.36, 1.62, 0);
  const dlOrb = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 0), dlOrbMat);
  dlOrb.position.set(0, 2.1, 0);
  dailyLeaderBeacon.add(dlPole, dlBanner, dlOrb);
  dailyLeaderBeacon.visible = false;
  scene.add(dailyLeaderBeacon);
  let elapsedRenderTime = 0;
  let lanternTrailTimer = 0;
  let shakeIntensity = 0;
  let camX = 0;
  let camY = 9.5;
  let camZ = -7.5;

  const sharedParticleGeo = new THREE.DodecahedronGeometry(0.13, 0);
  const sharedSkyParticleGeo = new THREE.DodecahedronGeometry(0.22, 0);
  const splashWaterMat = new THREE.MeshStandardMaterial({ color: 0xe4fbff, roughness: 0.45 });
  const splashSkyMat = new THREE.MeshStandardMaterial({ color: 0xfff8ef, roughness: 0.45 });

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

  const addToriiGate = (
    parent: THREE.Group,
    x: number,
    y: number,
    z: number,
    fadeableWorldZ?: number,
    isCelestial = false
  ): void => {
    const gate = new THREE.Group();
    gate.position.set(x, y, z);

    const gToriiMat = fadeableWorldZ !== undefined ? toriiMat.clone() : toriiMat;
    const gCapMat = fadeableWorldZ !== undefined ? toriiCapMat.clone() : toriiCapMat;
    if (isCelestial) {
      gToriiMat.color.setHex(0xeab308);
      gToriiMat.emissive.setHex(0x6b21a8);
      gToriiMat.emissiveIntensity = 0.38;
      gCapMat.color.setHex(0x3b0764);
    }
    if (fadeableWorldZ !== undefined) {
      gToriiMat.transparent = true;
      gCapMat.transparent = true;
      milestoneGates.push({ z: fadeableWorldZ, mats: [gToriiMat, gCapMat] });
    }

    const pillarSpan = isCelestial ? 2.55 : fadeableWorldZ !== undefined ? 2.25 : 1.45;
    const pillarH = isCelestial ? 4.9 : fadeableWorldZ !== undefined ? 4.2 : 3.2;

    if (isCelestial) {
      for (const px of [-pillarSpan, pillarSpan]) {
        const starOrb = new THREE.Mesh(new THREE.OctahedronGeometry(0.28, 0), lanternGlowMat);
        starOrb.position.set(px, pillarH + 0.55, 0);
        gate.add(starOrb);
      }
    }

    for (const px of [-pillarSpan, pillarSpan]) {
      const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.17, pillarH, 8), gToriiMat);
      pillar.position.set(px, pillarH * 0.5, 0);
      pillar.castShadow = true;
      gate.add(pillar);

      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 0.35, 8), gCapMat);
      base.position.set(px, 0.18, 0);
      gate.add(base);
    }

    // Lower crossbeam (nuki)
    const lower = new THREE.Mesh(new THREE.BoxGeometry(pillarSpan * 2 + 1.0, 0.18, 0.22), gToriiMat);
    lower.position.set(0, pillarH - 0.65, 0);
    lower.castShadow = true;
    gate.add(lower);

    // Upper curved lintel (kasagi)
    const upper = new THREE.Mesh(new THREE.BoxGeometry(pillarSpan * 2 + 1.6, 0.26, 0.32), gToriiMat);
    upper.position.set(0, pillarH - 0.05, 0);
    upper.castShadow = true;
    gate.add(upper);

    const cap = new THREE.Mesh(new THREE.BoxGeometry(pillarSpan * 2 + 1.8, 0.12, 0.38), gCapMat);
    cap.position.set(0, pillarH + 0.12, 0);
    gate.add(cap);

    parent.add(gate);
  };

  const addShrineLantern = (parent: THREE.Group, x: number, y: number, z: number, scale = 1): void => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.scale.setScalar(scale);

    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.3, 0.22, 6), concreteMat);
    plinth.position.y = 0.11;
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 0.95, 6), concreteMat);
    post.position.y = 0.68;
    post.castShadow = true;
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.32, 0.32), lanternGlowMat);
    lamp.position.y = 1.28;
    const roof = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.28, 4), toriiCapMat);
    roof.rotation.y = Math.PI / 4;
    roof.position.y = 1.56;
    g.add(plinth, post, lamp, roof);
    parent.add(g);
  };

  const addRiversidePavilion = (parent: THREE.Group, side: number, z: number): void => {
    const pav = new THREE.Group();
    pav.position.set(side * 7.6, 0.65, z);

    const deck = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.22, 3.6), woodDeckMat);
    deck.castShadow = true;
    deck.receiveShadow = true;
    pav.add(deck);

    // Vermilion corner posts
    for (const px of [-1.1, 1.1]) {
      for (const pz of [-1.45, 1.45]) {
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 2.2, 6), toriiMat);
        col.position.set(px, 1.15, pz);
        col.castShadow = true;
        pav.add(col);
      }
    }

    // Gabled dark slate roof
    const roof = new THREE.Mesh(new THREE.ConeGeometry(2.75, 1.15, 4), toriiCapMat);
    roof.rotation.y = Math.PI / 4;
    roof.scale.set(1.0, 1.0, 1.25);
    roof.position.y = 2.65;
    roof.castShadow = true;
    pav.add(roof);

    // Warm glowing lantern hanging under the eaves on the river-facing side
    const glow = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 6), lanternGlowMat);
    glow.position.set(-side * 1.15, 1.82, 0);
    pav.add(glow);

    parent.add(pav);
  };

  const waterfallMeshes: Array<{ mesh: THREE.Mesh; phase: number; baseY: number }> = [];

  const addCliffWaterfall = (parent: THREE.Group, side: number, z: number, phase: number): void => {
    const wfGroup = new THREE.Group();
    wfGroup.position.set(side * 8.6, 0, z);

    // Stepped cliff outcrop behind the waterfall
    const cliff = new THREE.Mesh(new THREE.DodecahedronGeometry(3.2, 0), cliffRockMat);
    cliff.scale.set(1.1, 1.85, 1.3);
    cliff.position.set(side * 1.8, 3.0, 0);
    cliff.castShadow = true;
    wfGroup.add(cliff);

    // Foaming vertical water ribbon
    const ribbon = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 5.4), waterfallMat);
    ribbon.position.set(-side * 0.65, 2.45, 0);
    ribbon.rotation.y = side > 0 ? -Math.PI / 2 : Math.PI / 2;
    wfGroup.add(ribbon);
    waterfallMeshes.push({ mesh: ribbon, phase, baseY: 2.45 });

    // Mist puffs at splash pool
    for (let m = 0; m < 3; m++) {
      const puff = new THREE.Mesh(new THREE.DodecahedronGeometry(0.55 + m * 0.14, 0), mistPuffMat);
      puff.scale.set(1.4, 0.55, 1.4);
      puff.position.set(-side * (1.2 + m * 0.35), -0.05 + m * 0.12, (m - 1) * 0.65);
      wfGroup.add(puff);
    }

    parent.add(wfGroup);
  };

  // Infinite-recycling riverside gorge corridor (6 × 28m segments = 168m)
  const RIVER_SEG_LEN = 28;
  const RIVER_SEG_COUNT = 6;
  const corridorGroup = new THREE.Group();
  const riverSegments: THREE.Group[] = [];
  for (let s = 0; s < RIVER_SEG_COUNT; s++) {
    const seg = new THREE.Group();
    seg.position.z = (s - 1) * RIVER_SEG_LEN;

    for (const side of [-1, 1]) {
      // Grass embankment & sculpted limestone river curb
      const slope = new THREE.Mesh(new THREE.BoxGeometry(9.5, 2.6, RIVER_SEG_LEN + 0.4), grassMat);
      slope.position.set(side * 10.0, 0.45, RIVER_SEG_LEN * 0.5);
      slope.rotation.z = side * 0.22;
      slope.receiveShadow = true;
      seg.add(slope);

      const curb = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.58, RIVER_SEG_LEN + 0.4), concreteMat);
      curb.position.set(side * 5.25, -0.14, RIVER_SEG_LEN * 0.5);
      curb.receiveShadow = true;
      seg.add(curb);

      // Terraced cliff rocks & riverside boulders
      for (let b = 0; b < 3; b++) {
        const bz = 4 + b * 9.2 + (side > 0 ? 2.5 : 0);
        const boulder = new THREE.Mesh(
          new THREE.DodecahedronGeometry(0.65 + ((s + b) % 3) * 0.25, 0),
          boulderMat
        );
        boulder.scale.set(1.25, 0.72, 1.15);
        boulder.position.set(side * (5.65 + (b % 2) * 0.45), 0.12, bz);
        boulder.rotation.y = (s + b) * 1.1;
        boulder.castShadow = true;
        seg.add(boulder);

        const cliff = new THREE.Mesh(
          new THREE.DodecahedronGeometry(2.4 + ((s + b) % 2) * 0.85, 0),
          cliffRockMat
        );
        cliff.scale.set(1.3, 1.5 + (b % 2) * 0.55, 1.45);
        cliff.position.set(side * (12.8 + (b % 2) * 1.6), 2.8, bz);
        seg.add(cliff);
      }

      // Stylized sakura & pine trees along the upper terrace
      for (let t = 0; t < 4; t++) {
        const tz = 3.2 + t * 6.8 + (side > 0 ? 1.8 : 0);
        addTree(seg, side * (6.9 + (t % 2) * 1.1), 0.6, tz, (s + t + (side > 0 ? 1 : 0)) % 3 === 0);
      }

      // Warm glowing stone shrine lanterns (Tōrō) flanking the riverbanks
      addShrineLantern(seg, side * 5.35, 0.16, side > 0 ? 8.5 : 21.5, 0.92);
    }

    // Alternate cliffside waterfall on one bank and wooden shrine pavilion on the other
    const wfSide = s % 2 === 0 ? 1 : -1;
    addCliffWaterfall(seg, wfSide, 14.0, s * 1.7);
    if (s % 2 === 1) {
      addRiversidePavilion(seg, -wfSide, 14.5);
    }

    corridorGroup.add(seg);
    riverSegments.push(seg);
  }
  scene.add(corridorGroup);

  // Gently drifting glowing river paper lanterns (Tōrō Nagashi) along the outer water margins
  interface FloatingLantern {
    group: THREE.Group;
    side: number;
    xOffset: number;
    zOffset: number;
    phase: number;
  }
  const floatingLanternGroup = new THREE.Group();
  const floatingLanterns: FloatingLantern[] = [];
  for (let i = 0; i < 12; i++) {
    const lg = new THREE.Group();
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.06, 0.38), woodDeckMat);
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.28, 0.24), paperLanternMat);
    body.position.y = 0.17;
    lg.add(base, body);
    floatingLanternGroup.add(lg);
    floatingLanterns.push({
      group: lg,
      side: i % 2 === 0 ? 1 : -1,
      xOffset: 3.85 + (i % 3) * 0.28,
      zOffset: i * 5.2 - 4,
      phase: i * 1.3,
    });
  }
  scene.add(floatingLanternGroup);

  // Floating Sky Islands with mini sakura trees & shrine lanterns for Cloud Gorge
  const skyIslandsGroup = new THREE.Group();
  const skyIslands: Array<{ group: THREE.Group; baseX: number; baseY: number; zOffset: number; phase: number }> = [];
  for (let i = 0; i < 8; i++) {
    const isl = new THREE.Group();
    const side = i % 2 === 0 ? 1 : -1;
    const rock = new THREE.Mesh(new THREE.ConeGeometry(2.1 + (i % 3) * 0.55, 3.6, 6), cliffRockMat);
    rock.rotation.x = Math.PI;
    rock.position.y = -1.75;
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(2.2 + (i % 3) * 0.55, 1.9 + (i % 3) * 0.45, 0.42, 7), grassMat);
    cap.position.y = 0.1;
    isl.add(rock, cap);
    addTree(isl, side * 0.4, 0.25, 0.2, i % 2 === 0);
    if (i % 2 === 1) {
      addShrineLantern(isl, -side * 0.85, 0.28, -0.35, 0.78);
    }
    skyIslandsGroup.add(isl);
    skyIslands.push({
      group: isl,
      baseX: side * (7.2 + (i % 3) * 2.1),
      baseY: -1.6 + (i % 4) * 1.25,
      zOffset: i * 11.5 - 6,
      phase: i * 0.9,
    });
  }
  skyIslandsGroup.visible = false;
  scene.add(skyIslandsGroup);

  // Layered painterly distant mountain ridges (near dark-teal hills + far hazy peaks)
  const mountainRangeGroup = new THREE.Group();
  const nearRidgeSpecs = [
    { x: -34, r: 16, h: 16, sx: 1.5, sz: 0.9, rot: 0.4, z: -6 },
    { x: -16, r: 14, h: 19, sx: 1.35, sz: 0.85, rot: 1.1, z: -2 },
    { x: 4, r: 13, h: 14, sx: 1.6, sz: 0.95, rot: 2.2, z: -4 },
    { x: 22, r: 15, h: 20, sx: 1.3, sz: 0.85, rot: 0.8, z: -1 },
    { x: 39, r: 17, h: 17, sx: 1.45, sz: 0.9, rot: 1.7, z: -5 },
  ];
  for (const s of nearRidgeSpecs) {
    const peak = new THREE.Mesh(new THREE.ConeGeometry(s.r, s.h, 5), mountainMat);
    peak.scale.set(s.sx, 1, s.sz);
    peak.rotation.y = s.rot;
    peak.position.set(s.x, s.h * 0.34, s.z);
    mountainRangeGroup.add(peak);
  }
  const farRidgeSpecs = [
    { x: -42, r: 22, h: 28, sx: 1.6, sz: 1.0, rot: 0.9, z: 14 },
    { x: -20, r: 20, h: 34, sx: 1.4, sz: 1.0, rot: 2.1, z: 18 },
    { x: 2, r: 24, h: 38, sx: 1.5, sz: 1.1, rot: 0.3, z: 22 },
    { x: 25, r: 21, h: 32, sx: 1.45, sz: 1.0, rot: 1.5, z: 16 },
    { x: 46, r: 23, h: 26, sx: 1.55, sz: 1.0, rot: 2.6, z: 14 },
  ];
  for (const s of farRidgeSpecs) {
    const peak = new THREE.Mesh(new THREE.ConeGeometry(s.r, s.h, 6), mountainFarMat);
    peak.scale.set(s.sx, 1, s.sz);
    peak.rotation.y = s.rot;
    peak.position.set(s.x, s.h * 0.36, s.z);
    mountainRangeGroup.add(peak);
  }
  scene.add(mountainRangeGroup);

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

    // Warm welcoming shrine lanterns flanking the starting bank
    addShrineLantern(banksGroup, -3.9, startY, -0.4, 0.95);
    addShrineLantern(banksGroup, 3.9, startY, -0.4, 0.95);

    // Finish bank + iconic stairs + Torii gate & warm lanterns (for discrete crossing URLs)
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
      addShrineLantern(banksGroup, -1.85, fy, fz + 0.5, 1.0);
      addShrineLantern(banksGroup, 1.85, fy, fz + 0.5, 1.0);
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

    const isChord = node.type === 'chord' && Boolean(node.chordSlot);
    const isBridge = node.type === 'bridge' && Boolean(node.sequenceSlots);
    const slabScaleX = isChord ? 1.52 : 1.0;

    let foamRing: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial> | null = null;
    if (isBridge) {
      // Elongated 3-beat carved stone bridge slab with twin jade-gold trim rails
      const slabBody = new THREE.Mesh(new THREE.BoxGeometry(1.48, height, 2.58), stableMat);
      slabBody.position.y = -height * 0.5;
      slabBody.castShadow = true;
      slabBody.receiveShadow = true;
      group.add(slabBody);

      const slabCollar = new THREE.Mesh(
        new THREE.BoxGeometry(1.56, 0.13, 2.66),
        currentCrossingId === 'cloud' || node.y > 4 ? lanternGlowMat : wetCollarMat
      );
      slabCollar.position.y = -height + 0.05;
      group.add(slabCollar);

      for (const rx of [-0.71, 0.71]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.055, 2.5), shortcutRingMat);
        rail.position.set(rx, 0.02, 0);
        group.add(rail);
      }
    } else {
      // Beveled top cap + sculpted stone body
      const topCap = new THREE.Mesh(
        new THREE.CylinderGeometry(node.radius * 0.96, node.radius * 1.02, 0.08, segments),
        mat
      );
      topCap.scale.x = slabScaleX;
      topCap.position.y = -0.04;
      topCap.castShadow = true;
      topCap.receiveShadow = true;
      group.add(topCap);

      const baseMesh = new THREE.Mesh(
        new THREE.CylinderGeometry(node.radius * 1.02, node.radius * 0.9, height - 0.08, segments),
        mat
      );
      baseMesh.scale.x = slabScaleX;
      baseMesh.position.y = -0.08 - (height - 0.08) * 0.5;
      baseMesh.castShadow = true;
      baseMesh.receiveShadow = true;
      group.add(baseMesh);

      // Dark wet-waterline collar (or glowing sky-rune underside on Cloud Crossing)
      const wetCollar = new THREE.Mesh(
        new THREE.CylinderGeometry(node.radius * 1.04, node.radius * 1.09, 0.13, segments),
        currentCrossingId === 'cloud' || node.y > 4 ? lanternGlowMat : wetCollarMat
      );
      wetCollar.scale.x = slabScaleX;
      wetCollar.position.y = -height + 0.05;
      group.add(wetCollar);

      // Subtle animated foam ring hugging river stones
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
        foamRing.scale.x = slabScaleX;
        foamRing.position.y = -0.26;
        group.add(foamRing);
      }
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

    // Torii Milestone Gate straddling every 25th stone (Celestial Gate at Stone 100 / 200+!)
    if ((currentCrossingId === 'endless' || currentCrossingId === 'daily') && (node.index + 1) % 25 === 0) {
      addToriiGate(group, -node.x, 0.02, 0.25, node.z + 0.25, (node.index + 1) % 100 === 0);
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

    // Fading Golden Lantern hovering above bonus lantern stones
    let lanternOrb: THREE.Group | null = null;
    if (node.hasLantern) {
      lanternOrb = new THREE.Group();
      const lBody = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.14, 0.34, 8), lanternGlowMat);
      const lCapTop = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.05, 8), toriiCapMat);
      lCapTop.position.y = 0.19;
      const lCapBot = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.05, 8), toriiCapMat);
      lCapBot.position.y = -0.19;
      const lHalo = new THREE.Mesh(new THREE.RingGeometry(0.24, 0.31, 16), shortcutRingMat);
      lHalo.rotation.x = -Math.PI / 2;
      lHalo.position.y = -0.35;
      lanternOrb.add(lBody, lCapTop, lCapBot, lHalo);
      lanternOrb.position.set(0, 1.15, 0);
      group.add(lanternOrb);
    }

    // Top glyph decal(s) — rotated +PI around Y so glyphs face right-side-up toward the camera
    const glyphSize = isBridge ? 0.78 : isChord ? node.radius * 1.06 : node.radius * 1.48;
    const glyphGeo = new THREE.PlaneGeometry(glyphSize, glyphSize);
    glyphGeo.rotateX(-Math.PI / 2);
    glyphGeo.rotateY(Math.PI);
    const glyphMat = new THREE.MeshBasicMaterial({
      map: getGlyphTexture('?', 'neutral'),
      transparent: true,
      depthWrite: false,
    });
    const glyphMesh = new THREE.Mesh(glyphGeo, glyphMat);
    glyphMesh.position.set(isChord ? 0.42 : 0, 0.035, isBridge ? -0.82 : 0);
    group.add(glyphMesh);

    let glyphMesh2: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial> | null = null;
    let glyphMesh3: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial> | null = null;
    let bridgeRibbon: THREE.Sprite[] | null = null;
    if (isChord) {
      const glyphGeo2 = new THREE.PlaneGeometry(glyphSize, glyphSize);
      glyphGeo2.rotateX(-Math.PI / 2);
      glyphGeo2.rotateY(Math.PI);
      const glyphMat2 = new THREE.MeshBasicMaterial({
        map: getGlyphTexture('?', 'right'),
        transparent: true,
        depthWrite: false,
      });
      glyphMesh2 = new THREE.Mesh(glyphGeo2, glyphMat2);
      glyphMesh2.position.set(-0.42, 0.035, 0);
      group.add(glyphMesh2);

      // Subtle golden bridge bar linking the twin Chord glyphs
      const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.015, 0.06), shortcutRingMat);
      bridge.position.set(0, 0.03, 0);
      group.add(bridge);
    } else if (isBridge) {
      const makeBridgeGlyph = (zPos: number) => {
        const gGeo = new THREE.PlaneGeometry(glyphSize, glyphSize);
        gGeo.rotateX(-Math.PI / 2);
        gGeo.rotateY(Math.PI);
        const gMat = new THREE.MeshBasicMaterial({
          map: getGlyphTexture('?', 'neutral'),
          transparent: true,
          depthWrite: false,
        });
        const m = new THREE.Mesh(gGeo, gMat);
        m.position.set(0, 0.035, zPos);
        group.add(m);
        return m;
      };
      glyphMesh2 = makeBridgeGlyph(0);
      glyphMesh3 = makeBridgeGlyph(0.82);

      // Tobi stands on (and in front of) the slab glyphs mid-sequence, hiding beats 2 & 3 from the
      // 3/4 camera. Mirror the sequence in a floating row above the far end of the slab, drawn on top.
      // Group is rotated like the glyph decals (+PI on Y), so local +x reads right-to-left on screen
      bridgeRibbon = [0.62, 0, -0.62].map((x) => {
        const sprite = new THREE.Sprite(
          new THREE.SpriteMaterial({
            map: getGlyphTexture('?', 'neutral'),
            transparent: true,
            depthTest: false,
            depthWrite: false,
          })
        );
        sprite.position.set(x, 1.0, 0.7);
        sprite.scale.setScalar(0.56);
        sprite.renderOrder = 20;
        sprite.visible = false;
        group.add(sprite);
        return sprite;
      });
    }

    stonesGroup.add(group);
    return {
      node,
      group,
      glyphMesh,
      glyphMesh2,
      glyphMesh3,
      lanternOrb,
      lanternCollected: false,
      foamRing,
      baseY: node.y,
      dipOffset: 0,
      revealPop: 0,
      wasMistVeiled: node.type === 'mist',
      lastGlyphKey: '',
      lastGlyphKey2: '',
      lastGlyphKey3: '',
      bridgeRibbon,
      lastRibbonKey: '',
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

    smoothSkyBlend = crossingId === 'cloud' ? 1 : 0;
    smoothBiomeProgress = crossingId === 'cloud' ? 2 : crossingId === 'spillway' ? 1 : 0;
    cloudMat.opacity = crossingId === 'cloud' ? 0.88 : 0;
    cloudMat.color.setHex(0xfff8ef);
    cloudSkyMat.opacity = crossingId === 'cloud' ? 1 : 0;
    cloudSkyMat.color.setHex(0xffffff);
    daySkyMat.color.setHex(0xffffff);
    waterMesh.position.y = -0.32;
    corridorGroup.position.y = 0;
    reedInst.position.y = 0;
    floatingLanternGroup.position.y = 0;
    mountainRangeGroup.position.y = 0;
    skyIslandsGroup.position.y = 0;

    scene.fog = new THREE.Fog(pal.fog, 24, 64);
    sun.color.setHex(pal.sun);
    sun.intensity = pal.sunIntensity;
    hemi.color.setHex(0xdff5ff);
    petalMat.color.setHex(pal.petalColor);
    waterMesh.visible = crossingId !== 'cloud';
    reedInst.visible = crossingId !== 'cloud';
    corridorGroup.visible = crossingId !== 'cloud';
    floatingLanternGroup.visible = crossingId !== 'cloud';
    cloudGroup.visible = crossingId === 'cloud';
    skyIslandsGroup.visible = crossingId === 'cloud';
    mountainRangeGroup.visible = crossingId !== 'cloud';
    mountainMat.color.setHex(crossingId === 'spillway' ? 0x8a6d6e : 0x5f8596);
    refreshSkyEnvironment(crossingId === 'cloud');
  };

  const syncCrossing = (graph: CrossingGraph, crossingId: CrossingId, pbStoneIndex = 0): void => {
    currentCrossingId = crossingId;
    currentPbStoneIndex = pbStoneIndex;
    for (const sv of stoneVisuals.values()) {
      sv.glyphMesh.material.dispose();
      sv.glyphMesh2?.material.dispose();
      sv.glyphMesh3?.material.dispose();
      sv.bridgeRibbon?.forEach((sp) => sp.material.dispose());
      sv.foamRing?.material.dispose();
    }
    for (const mg of milestoneGates) {
      for (const m of mg.mats) m.dispose();
    }
    milestoneGates.length = 0;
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
    // Triple concentric impact ripples for dramatic splash weight
    spawnRing(x, y, z, color, isSky ? 3.8 : 3.4, 0.75);
    spawnRing(x, y + 0.04, z, 0xffffff, isSky ? 2.6 : 2.3, 0.55);
    spawnRing(x, y - 0.02, z, isSky ? 0xffdfb0 : 0x7ce8f5, isSky ? 4.6 : 4.4, 1.05);

    const count = isSky ? 20 : 32;
    const mat = isSky ? splashSkyMat : splashWaterMat;
    const geo = isSky ? sharedSkyParticleGeo : sharedParticleGeo;
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2 + Math.random() * 0.35;
      const isGeyser = i < count * 0.4;
      const spd = isGeyser ? 0.6 + Math.random() * 1.4 : 1.8 + Math.random() * 2.8;
      const m = new THREE.Mesh(geo, mat);
      m.scale.setScalar(isGeyser ? 1.25 : 0.95);
      m.position.set(x, y + 0.12, z);
      vfxGroup.add(m);
      particles.push({
        mesh: m,
        vx: Math.cos(ang) * spd,
        vy: isSky
          ? 2.4 + Math.random() * 2.6
          : isGeyser
            ? 5.2 + Math.random() * 3.8
            : 3.2 + Math.random() * 2.8,
        vz: Math.sin(ang) * spd,
        age: 0,
        maxAge: 0.72 + Math.random() * 0.42,
        sharedMat: true,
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

    // Smooth 4-biome atmosphere & geometry transitions (Sunlit River -> Golden Rapids -> Cloud Gorge -> Twilight Summit)
    if (currentCrossingId === 'endless' || currentCrossingId === 'daily') {
      const targetSkyBlend = Math.min(1, Math.max(0, (state.playerY - 1.2) / 8.8));
      const targetBiome = Math.min(3, Math.max(0, state.stonesCrossed / 25));
      const damp = Math.min(1, dt * 2.4);
      smoothSkyBlend += (targetSkyBlend - smoothSkyBlend) * damp;
      smoothBiomeProgress += (targetBiome - smoothBiomeProgress) * damp;

      // Cross-fade skybox spheres smoothly (zero 1-frame snap) + deepen tint in Twilight Summit (75+)
      const skyCross = Math.min(1, Math.max(0, (smoothSkyBlend - 0.12) / 0.68));
      const twilightT = Math.min(1, Math.max(0, smoothBiomeProgress - 2.0)); // 0 at Stone 50 -> 1 at Stone 75+
      const goldenT = Math.min(1, Math.max(0, smoothBiomeProgress)); // 0 at Stone 0 -> 1 at Stone 25+
      cloudSkyMat.opacity = skyCross;
      daySkyMat.color.setHex(0xffffff).lerp(new THREE.Color(0xffe4c4), Math.min(1, goldenT) * 0.25);
      cloudSkyMat.color.setHex(0xffffff).lerp(new THREE.Color(0x7c6cb0), twilightT * 0.55);

      const wantCloudEnv = smoothSkyBlend > 0.5;
      if (wantCloudEnv !== skyboxIsCloud) {
        refreshSkyEnvironment(wantCloudEnv);
      }

      // Clouds fade in smoothly from opacity 0 -> 0.88 (no pop-in)
      const cloudFade = Math.min(1, Math.max(0, (smoothSkyBlend - 0.08) / 0.52));
      cloudGroup.visible = cloudFade > 0.01;
      cloudMat.opacity = cloudFade * 0.88;
      cloudMat.color.setHex(0xfff6ec).lerp(new THREE.Color(0xcabbe8), twilightT * 0.65);

      // Sky islands rise smoothly up from beneath the cloud sea (no pop-in)
      const islandRise = Math.min(1, Math.max(0, (smoothSkyBlend - 0.14) / 0.50));
      skyIslandsGroup.visible = islandRise > 0.01;
      skyIslandsGroup.position.y = (1 - islandRise) * -16;

      // River gorge, water, reeds, and river lanterns sink smoothly beneath the cloud sea before hiding
      const riverHidden = smoothSkyBlend >= 0.98;
      waterMesh.visible = !riverHidden;
      corridorGroup.visible = !riverHidden;
      reedInst.visible = smoothSkyBlend < 0.78;
      floatingLanternGroup.visible = smoothSkyBlend < 0.84;
      mountainRangeGroup.visible = !riverHidden;
      const gorgeDrop = smoothSkyBlend * 18;
      corridorGroup.position.y = -gorgeDrop;
      waterMesh.position.y = -0.32 - smoothSkyBlend * 16;
      reedInst.position.y = -gorgeDrop;
      floatingLanternGroup.position.y = -smoothSkyBlend * 16;
      mountainRangeGroup.position.y = -smoothSkyBlend * 12;

      // Continuous 4-stop lighting, fog, particle & sky-dome interpolation (0=Sunlit, 1=Golden, 2=Cloud, 3=Twilight)
      const fogStops = [0xcbe8f2, 0xe6cbb0, 0xf2c2a2, 0x3a2f5c];
      const sunStops = [0xfff5db, 0xffd9a0, 0xffc68f, 0xb8a8f0];
      const hemiSkyStops = [0xdff5ff, 0xffeacc, 0xffe0d0, 0x6b5b9e];
      const zenithStops = [0x3b8ec9, 0x4573a6, 0x5c4d8a, 0x1d1838];
      const petalStops = [0xffc6d3, 0xffd27a, 0xfff6eb, 0xd8b4fe];
      const seg = Math.min(2, Math.floor(smoothBiomeProgress));
      const localT = smoothBiomeProgress - seg;

      const lerpHex = (stops: number[]) =>
        new THREE.Color(stops[seg]).lerp(new THREE.Color(stops[seg + 1]), localT);

      const curFog = lerpHex(fogStops);
      const curSun = lerpHex(sunStops);
      const curHemi = lerpHex(hemiSkyStops);
      const curZenith = lerpHex(zenithStops);

      skyMat.uniforms.uZenithColor.value.copy(curZenith);
      skyMat.uniforms.uHorizonColor.value.copy(curFog);
      if (scene.fog instanceof THREE.Fog) scene.fog.color.copy(curFog);
      sun.color.copy(curSun);
      hemi.color.copy(curHemi);
      petalMat.color.copy(lerpHex(petalStops));
      petalMat.opacity = 0.78 + twilightT * (0.15 + Math.sin(elapsedRenderTime * 4.5) * 0.12);
      mountainMat.color.setHex(0x5c8090).lerp(new THREE.Color(0x7c5e82), Math.min(1, smoothBiomeProgress / 2)).lerp(new THREE.Color(0x3a2e58), twilightT * 0.65);
      mountainFarMat.color.setHex(0x8aa8b8).lerp(new THREE.Color(0xb88b9c), Math.min(1, smoothBiomeProgress / 2)).lerp(new THREE.Color(0x4c3f70), twilightT * 0.65);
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
      } else if (ev.type === 'CHORD_PRIME') {
        const sv = stoneVisuals.get(ev.stoneId);
        if (sv) spawnRing(sv.node.x, sv.node.y + 0.04, sv.node.z, 0xffd166, 2.1, 0.35);
      } else if (ev.type === 'BRIDGE_STEP') {
        spawnRing(
          ev.x,
          ev.y + 0.04,
          ev.z,
          ev.stepIndex === 3 ? 0xffd166 : 0x5eead4,
          ev.stepIndex === 3 ? 2.5 : 1.7,
          0.38
        );
      } else if (ev.type === 'LANTERN_COLLECT') {
        const sv = stoneVisuals.get(ev.stoneId);
        if (sv) {
          sv.lanternCollected = true;
          if (sv.lanternOrb) sv.lanternOrb.visible = false;
        }
        spawnRing(ev.x, ev.y + 0.3, ev.z, 0xffd166, 3.0, 0.55);
        spawnRing(ev.x, ev.y + 0.5, ev.z, 0xffffff, 2.0, 0.42);
      } else if (ev.type === 'SURGE_START') {
        if (!reducedMotion) shakeIntensity = Math.max(shakeIntensity, 0.14);
        spawnRing(state.playerX, state.playerY + 0.2, state.playerZ, 0xffe066, 3.6, 0.65);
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
        if (!reducedMotion) shakeIntensity = Math.max(shakeIntensity, 0.44);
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

      // Update Fading Golden Lantern hover & countdown fade
      if (sv.lanternOrb) {
        const isActiveL = state.activeLanternStoneId === sv.node.id;
        const alreadyPassed = sv.lanternCollected || sv.node.index < state.stonesCrossed || (isActiveL && state.lanternTimer <= 0);
        if (alreadyPassed) {
          sv.lanternOrb.visible = false;
        } else {
          sv.lanternOrb.visible = true;
          const frac = isActiveL ? Math.max(0.15, state.lanternTimer / state.lanternDuration) : 1;
          const bobSpeed = isActiveL ? 7.5 : 3.0;
          sv.lanternOrb.position.y = 1.12 + Math.sin(elapsedRenderTime * bobSpeed + sv.node.id) * 0.12;
          sv.lanternOrb.rotation.y = elapsedRenderTime * 1.4;
          sv.lanternOrb.scale.setScalar(0.55 + frac * 0.45);
        }
      }

      const label = isMistVeiled ? '?' : getGlyph(sv.node.slot);
      let accent: GlyphAccent = 'neutral';
      if (sv.node.type === 'bridge' && sv.node.sequenceSlots && sv.glyphMesh2 && sv.glyphMesh3) {
        const [s0, s1, s2] = sv.node.sequenceSlots;
        const onThisBridge = state.currentStoneId === sv.node.id;
        const prog = onThisBridge ? state.bridgeProgress : sv.node.index < state.stonesCrossed ? 3 : 0;
        const activeBeat = onThisBridge ? prog : isNextStone ? 0 : -1;
        const beatAccent = (idx: number): GlyphAccent =>
          idx < prog ? 'shortcut' : idx === activeBeat ? 'active' : 'neutral';

        accent = beatAccent(0);
        const l2 = getGlyph(s1);
        const a2 = beatAccent(1);
        const k2 = `${l2}|${a2}`;
        if (sv.lastGlyphKey2 !== k2) {
          sv.glyphMesh2.material.map = getGlyphTexture(l2, a2);
          sv.glyphMesh2.material.needsUpdate = true;
          sv.lastGlyphKey2 = k2;
        }
        const l3 = getGlyph(s2);
        const a3 = beatAccent(2);
        const k3 = `${l3}|${a3}`;
        if (sv.lastGlyphKey3 !== k3) {
          sv.glyphMesh3.material.map = getGlyphTexture(l3, a3);
          sv.glyphMesh3.material.needsUpdate = true;
          sv.lastGlyphKey3 = k3;
        }
        if (sv.bridgeRibbon) {
          const showRibbon = onThisBridge && prog < 3 && state.playerState !== 'Falling';
          const labels = [getGlyph(s0), getGlyph(s1), getGlyph(s2)];
          const rk = showRibbon ? `${labels.join('')}|${prog}` : 'hidden';
          if (sv.lastRibbonKey !== rk) {
            sv.lastRibbonKey = rk;
            sv.bridgeRibbon.forEach((sp, i) => {
              sp.visible = showRibbon;
              if (!showRibbon) return;
              sp.material.map = getGlyphTexture(labels[i], beatAccent(i));
              sp.material.opacity = i < prog ? 0.55 : 1;
              sp.material.needsUpdate = true;
              sp.scale.setScalar(i === activeBeat ? 0.7 : 0.52);
            });
          }
        }
        // Keep s0 label synced cleanly
        const l1 = getGlyph(s0);
        const k1 = `${l1}|${accent}`;
        if (sv.lastGlyphKey !== k1) {
          sv.glyphMesh.material.map = getGlyphTexture(l1, accent);
          sv.glyphMesh.material.needsUpdate = true;
          sv.lastGlyphKey = k1;
        }
        continue;
      } else if (sv.glyphMesh2 && sv.node.chordSlot) {
        // Twin Chord Stone: left slot in teal, right slot in coral (or gold when primed!)
        const leftPrimed = isNextStone && state.chordHalfSlot === sv.node.slot;
        const rightPrimed = isNextStone && state.chordHalfSlot === sv.node.chordSlot;
        accent = leftPrimed ? 'shortcut' : 'left';
        const label2 = getGlyph(sv.node.chordSlot);
        const accent2: GlyphAccent = rightPrimed ? 'shortcut' : 'right';
        const key2 = `${label2}|${accent2}`;
        if (sv.lastGlyphKey2 !== key2) {
          sv.glyphMesh2.material.map = getGlyphTexture(label2, accent2);
          sv.glyphMesh2.material.needsUpdate = true;
          sv.lastGlyphKey2 = key2;
        }
      } else if (isMistVeiled) {
        accent = 'mist';
      } else if (
        sv.node.type === 'echo' &&
        state.mode !== 'twister' &&
        sv.node.index >= state.stonesCrossed &&
        !(isNextStone && state.echoRemaining > 0)
      ) {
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

    // Keep water plane, infinite riverside corridor, waterfalls, river lanterns, sky islands & mountains synced to playerZ
    if (waterMesh.visible) {
      waterMesh.position.z = state.playerZ + 40;
    }

    if (corridorGroup.visible) {
      const baseSeg = Math.floor(state.playerZ / RIVER_SEG_LEN) - 1;
      for (let s = 0; s < RIVER_SEG_COUNT; s++) {
        const segIndex = baseSeg + s;
        const slot = ((segIndex % RIVER_SEG_COUNT) + RIVER_SEG_COUNT) % RIVER_SEG_COUNT;
        riverSegments[slot].position.z = segIndex * RIVER_SEG_LEN;
      }
      for (const wf of waterfallMeshes) {
        wf.mesh.position.y = wf.baseY + Math.sin(elapsedRenderTime * 5.2 + wf.phase) * 0.14;
      }
    }

    if (floatingLanternGroup.visible) {
      const wrapSpan = 64;
      for (const fl of floatingLanterns) {
        const relZ = ((fl.zOffset - elapsedRenderTime * 0.55 - state.playerZ + 10) % wrapSpan + wrapSpan) % wrapSpan - 10;
        fl.group.position.set(
          fl.side * fl.xOffset + Math.sin(elapsedRenderTime * 1.1 + fl.phase) * 0.14,
          -0.28 + Math.sin(elapsedRenderTime * 2.4 + fl.phase) * 0.035,
          state.playerZ + relZ
        );
        fl.group.rotation.y = Math.sin(elapsedRenderTime * 0.6 + fl.phase) * 0.25;
      }
    }

    if (mountainRangeGroup.visible) {
      mountainRangeGroup.position.x = 0;
      mountainRangeGroup.position.z = state.playerZ + 66;
    }

    if (cloudGroup.visible) {
      const cloudSpan = 116;
      const baseCloudY = Math.max(4, state.playerY);
      for (const cp of cloudPuffs) {
        const relZ = ((cp.zOffset - state.playerZ + 16) % cloudSpan + cloudSpan) % cloudSpan - 16;
        cp.mesh.position.set(
          cp.baseX + Math.sin(elapsedRenderTime * 0.35 + cp.phase) * 0.65,
          baseCloudY + cp.baseY,
          state.playerZ + relZ
        );
      }
    }

    if (skyIslandsGroup.visible) {
      const islSpan = 92;
      for (const isl of skyIslands) {
        const relZ = ((isl.zOffset - state.playerZ + 14) % islSpan + islSpan) % islSpan - 14;
        isl.group.position.set(
          isl.baseX,
          state.playerY + isl.baseY + Math.sin(elapsedRenderTime * 1.3 + isl.phase) * 0.28,
          state.playerZ + relZ
        );
      }
    }

    // Position Daily River #1 Leader Beacon beside today's top stone (if loaded and in graph)
    if (currentCrossingId === 'daily' && currentDailyLeaderStone > 0) {
      let leaderStone: StoneNode | null = null;
      for (const sv of stoneVisuals.values()) {
        if (!sv.node.isShortcut && sv.node.index === currentDailyLeaderStone - 1) {
          leaderStone = sv.node;
          break;
        }
      }
      if (leaderStone) {
        dailyLeaderBeacon.visible = true;
        dailyLeaderBeacon.position.set(
          leaderStone.x - (leaderStone.radius + 0.36),
          leaderStone.y,
          leaderStone.z
        );
        dlOrb.rotation.y = elapsedRenderTime * 2.4;
        dlOrb.position.y = 2.1 + Math.sin(elapsedRenderTime * 3.2) * 0.1;
      } else {
        dailyLeaderBeacon.visible = false;
      }
    } else {
      dailyLeaderBeacon.visible = false;
    }

    // Smoothly fade Torii Milestone Gates to translucent when runner is near so stones behind are 100% readable
    for (const mg of milestoneGates) {
      const dz = mg.z - state.playerZ;
      const inSightline = dz > -2.5 && dz < 8.5;
      const targetOp = inSightline ? 0.16 : 1.0;
      for (const m of mg.mats) {
        m.opacity += (targetOp - m.opacity) * Math.min(1, dt * 8);
        m.depthWrite = m.opacity > 0.7;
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

    // Gently sway riverside reeds and recycle them infinitely along playerZ
    if (reedInst.visible) {
      const reedSpan = 76;
      for (let i = 0; i < reedCount; i++) {
        const rd = reedBaseData[i];
        const relZ = ((rd.z - state.playerZ + 10) % reedSpan + reedSpan) % reedSpan - 10;
        reedDummy.position.set(rd.x, -0.1, state.playerZ + relZ);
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

    // Update sweeping Chasing Current wave behind runner (Stone 25+)
    chasingWaveGroup.visible = state.currentActive && state.playerState !== 'BankIdle';
    if (chasingWaveGroup.visible) {
      chasingWaveGroup.position.set(0, Math.max(0, state.playerY - 0.18), state.currentZ);
      for (let i = 1; i < chasingWaveGroup.children.length; i++) {
        chasingWaveGroup.children[i].position.y =
          0.26 + Math.sin(elapsedRenderTime * 6.5 + i * 0.9) * 0.14;
      }
    }

    // Glowing lantern mote trail in Cloud Gorge, Spirit Surge, or during Flow ×3+
    const inSky = currentCrossingId === 'cloud' || state.playerY > 4.5;
    if (
      !reducedMotion &&
      (inSky || state.surgeActive || state.flowMultiplier >= 3) &&
      (state.playerState === 'Airborne' || state.playerState === 'Grounded' || state.playerState === 'Cleared')
    ) {
      lanternTrailTimer += dt;
      const emitInterval = state.surgeActive ? 0.032 : state.flowMultiplier >= 4 ? 0.045 : 0.075;
      if (lanternTrailTimer >= emitInterval) {
        lanternTrailTimer = 0;
        const glowColor = state.surgeActive ? 0xffe066 : inSky ? 0xffd573 : activeTrailHex;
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
        if (!p.sharedMat && !Array.isArray(p.mesh.material)) {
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
    const camPlayerY = state.playerState === 'Falling' ? Math.max(state.arcStartY - 0.3, state.playerY) : state.playerY;
    let lookX = state.playerX * 0.35;
    let lookY = camPlayerY + (isPortrait ? -0.4 : 0.3);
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
      targetCamY = camPlayerY + (isPortrait ? 10.6 : 9.4);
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
    daySkySphere.position.copy(camera.position);
    cloudSkySphere.position.copy(camera.position);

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
    setDailyLeaderStone: (stoneIndex: number) => {
      currentDailyLeaderStone = Math.max(0, Math.floor(stoneIndex));
    },
    setScarfPalette,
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
