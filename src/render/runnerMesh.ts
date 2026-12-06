import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { GameState, StoneNode } from '../sim/types';

export interface RunnerRig {
  root: THREE.Group;
  loadCustomGlb(url: string): void;
  setScarfColor(hex: number): void;
  triggerEchoHop(): void;
  update(state: Readonly<GameState>, stonesById: Map<number, StoneNode>, dt: number): void;
}

export function createRunnerMesh(): RunnerRig {
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const tunicMat = new THREE.MeshStandardMaterial({ color: 0x1e2636, roughness: 0.55, metalness: 0.05 });
  const sashMat = new THREE.MeshStandardMaterial({ color: 0xf7f3ea, roughness: 0.5 });
  const scarfMat = new THREE.MeshStandardMaterial({ color: 0xe86b42, roughness: 0.55 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xf2c9a6, roughness: 0.65 });
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x1a1c22, roughness: 0.8 });
  const leftShoeMat = new THREE.MeshStandardMaterial({ color: 0x158a99, roughness: 0.45 });
  const rightShoeMat = new THREE.MeshStandardMaterial({ color: 0xe86b42, roughness: 0.45 });

  // Grounded contact shadow blob directly under the runner (scales with height so jump arcs read instantly)
  const shadowMat = new THREE.MeshBasicMaterial({
    color: 0x0b161c,
    transparent: true,
    opacity: 0.32,
    depthWrite: false,
  });
  const contactShadow = new THREE.Mesh(new THREE.CircleGeometry(0.36, 18), shadowMat);
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = 0.03;
  root.add(contactShadow);

  // Tapered athletic torso
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.2, 0.58, 8), tunicMat);
  torso.position.y = 0.88;
  torso.castShadow = true;
  bodyPivot.add(torso);

  // Belt / sash
  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.215, 0.215, 0.1, 8), sashMat);
  belt.position.y = 0.68;
  bodyPivot.add(belt);

  // Flowing scarf collar + trailing tail
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.06, 8, 14), scarfMat);
  collar.rotation.x = Math.PI / 2;
  collar.position.y = 1.16;
  collar.castShadow = true;
  bodyPivot.add(collar);

  const scarfTail = new THREE.Group();
  scarfTail.position.set(0, 1.15, -0.18);
  const tailSeg1 = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.06, 0.36), scarfMat);
  tailSeg1.position.set(0, -0.04, -0.16);
  tailSeg1.castShadow = true;
  scarfTail.add(tailSeg1);
  bodyPivot.add(scarfTail);

  // Rounded stylized head + hair cap
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.19, 12, 10), skinMat);
  head.position.y = 1.38;
  head.castShadow = true;
  bodyPivot.add(head);

  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.20, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.58), hairMat);
  hair.position.set(0, 1.4, -0.02);
  hair.rotation.x = -0.18;
  bodyPivot.add(hair);

  // Arms
  const makeArm = (x: number): THREE.Group => {
    const arm = new THREE.Group();
    arm.position.set(x, 1.12, 0);
    const mesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.065, 0.34, 4, 8), tunicMat);
    mesh.position.y = -0.2;
    mesh.castShadow = true;
    arm.add(mesh);
    bodyPivot.add(arm);
    return arm;
  };
  const leftArm = makeArm(-0.3);
  const rightArm = makeArm(0.3);

  // Legs + distinct L/R shoes
  const makeLeg = (x: number, shoeMat: THREE.Material): THREE.Group => {
    const leg = new THREE.Group();
    leg.position.set(x, 0.58, 0);
    const limb = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.32, 4, 8), tunicMat);
    limb.position.y = -0.22;
    limb.castShadow = true;
    leg.add(limb);

    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.12, 0.32), shoeMat);
    shoe.position.set(0, -0.49, 0.06);
    shoe.castShadow = true;
    leg.add(shoe);

    bodyPivot.add(leg);
    return leg;
  };
  // Camera sits at -Z looking toward +Z, so +X is screen-left (teal) and -X is screen-right (coral)
  const leftLeg = makeLeg(0.13, leftShoeMat);
  const rightLeg = makeLeg(-0.13, rightShoeMat);

  let animTime = 0;
  let echoHopTimer = 0;
  let mixer: THREE.AnimationMixer | null = null;
  const actions: Partial<Record<'Leap' | 'Wobble' | 'Splash', THREE.AnimationAction>> = {};
  let activeClip: 'Leap' | 'Wobble' | 'Splash' | null = null;
  let lastPlayerState: GameState['playerState'] | null = null;
  let lastTargetStoneId: number | null = null;
  let glbScarfMats: THREE.MeshStandardMaterial[] = [];
  let currentScarfHex = 0xd94832;

  const setScarfColor = (hex: number): void => {
    currentScarfHex = hex;
    scarfMat.color.setHex(hex);
    for (const m of glbScarfMats) {
      m.color.setHex(hex);
    }
  };

  const playClip = (name: 'Leap' | 'Wobble' | 'Splash' | null, forceRestart = false): void => {
    if (!mixer) return;
    if (name === activeClip && !forceRestart) return;
    if (activeClip && actions[activeClip]) {
      actions[activeClip]!.fadeOut(0.1);
    }
    activeClip = name;
    if (name && actions[name]) {
      const act = actions[name]!;
      act.reset();
      if (name === 'Wobble') {
        act.setLoop(THREE.LoopRepeat, Infinity);
        act.timeScale = 1.25;
      } else if (name === 'Leap') {
        act.setLoop(THREE.LoopOnce, 1);
        act.clampWhenFinished = true;
        act.timeScale = 1.45;
      } else {
        act.setLoop(THREE.LoopOnce, 1);
        act.clampWhenFinished = true;
        act.timeScale = 1.15;
      }
      act.fadeIn(0.06).play();
    }
  };

  const triggerEchoHop = (): void => {
    echoHopTimer = 0.22;
    playClip('Leap', true);
  };

  const update = (
    state: Readonly<GameState>,
    stonesById: Map<number, StoneNode>,
    dt: number
  ): void => {
    animTime += dt;
    root.position.set(state.playerX, state.playerY, state.playerZ);

    // Contact shadow stays on ground/stone plane when airborne
    const baseGroundY = state.crossingId === 'cloud' ? 10 : state.arcStartY;
    const heightAbove = Math.max(0, state.playerY - baseGroundY);
    if (state.playerState === 'Falling') {
      contactShadow.visible = false;
    } else {
      contactShadow.visible = true;
      contactShadow.position.y = -heightAbove + 0.04;
      const sc = Math.max(0.45, 1 - heightAbove * 0.4);
      contactShadow.scale.setScalar(sc);
      shadowMat.opacity = Math.max(0.08, 0.32 - heightAbove * 0.18);
    }

    // Reset transforms
    bodyPivot.position.set(0, 0, 0);
    bodyPivot.rotation.set(0, 0, 0);
    bodyPivot.scale.set(1, 1, 1);
    leftArm.rotation.set(0, 0, 0);
    rightArm.rotation.set(0, 0, 0);
    leftLeg.rotation.set(0, 0, 0);
    rightLeg.rotation.set(0, 0, 0);
    scarfTail.rotation.set(
      Math.sin(animTime * 5) * 0.12,
      Math.sin(animTime * 3.5) * 0.22,
      0
    );

    if (state.playerState === 'BankIdle' || state.playerState === 'Grounded') {
      if (echoHopTimer > 0) {
        echoHopTimer = Math.max(0, echoHopTimer - dt);
        const hopT = 1 - echoHopTimer / 0.22;
        const hopY = Math.sin(hopT * Math.PI) * 0.42;
        bodyPivot.position.y = hopY;
        const stretch = 1 + Math.sin(hopT * Math.PI) * 0.14;
        bodyPivot.scale.set(1 / Math.sqrt(stretch), stretch, 1 / Math.sqrt(stretch));
        leftArm.rotation.z = 0.85;
        rightArm.rotation.z = -0.85;
      } else {
        const breath = Math.sin(animTime * 3.4) * 0.025;
        bodyPivot.position.y = breath;
        leftArm.rotation.z = 0.14 + breath;
        rightArm.rotation.z = -0.14 - breath;
      }
    } else if (state.playerState === 'Airborne') {
      const t = Math.min(1, state.arcProgress);
      const lean = 0.28 + (state.flowMultiplier - 1) * 0.07;
      bodyPivot.rotation.x = lean;
      const stretch = 1 + Math.sin(t * Math.PI) * 0.12;
      bodyPivot.scale.set(1 / Math.sqrt(stretch), stretch, 1 / Math.sqrt(stretch));
      scarfTail.rotation.x = 0.45 + Math.sin(animTime * 18) * 0.15;

      if (state.oneLegHop) {
        if (state.lastFootSide === 'left') {
          rightLeg.rotation.x = -0.9;
          leftLeg.rotation.x = 0.25;
        } else {
          leftLeg.rotation.x = -0.9;
          rightLeg.rotation.x = 0.25;
        }
      } else {
        const swing = state.lastFootSide === 'left' ? 1 : -1;
        leftLeg.rotation.x = 0.55 * swing;
        rightLeg.rotation.x = -0.55 * swing;
      }
      leftArm.rotation.x = -0.5;
      rightArm.rotation.x = -0.5;
    } else if (state.playerState === 'Stretching') {
      const back = state.backStoneId !== null ? stonesById.get(state.backStoneId) : null;
      const front = state.targetStoneId !== null ? stonesById.get(state.targetStoneId) : null;
      if (back && front) {
        const dx = front.x - back.x;
        const dz = front.z - back.z;
        const dist = Math.sqrt(dx * dx + dz * dz);
        const angle = Math.min(0.85, dist * 0.28);
        bodyPivot.position.y = -0.14;
        bodyPivot.rotation.z = Math.sin(animTime * 8) * 0.07;
        leftLeg.rotation.x = -angle;
        rightLeg.rotation.x = angle;
        leftLeg.rotation.z = -0.18;
        rightLeg.rotation.z = 0.18;
        leftArm.rotation.z = 0.85;
        rightArm.rotation.z = -0.85;
      }
    } else if (state.playerState === 'Wobbling') {
      const sway = Math.sin(animTime * 24) * (mixer ? 0.16 : 0.38);
      bodyPivot.rotation.z = sway;
      leftArm.rotation.x = animTime * 18;
      rightArm.rotation.x = -animTime * 18;
      leftArm.rotation.z = 0.7;
      rightArm.rotation.z = -0.7;
      scarfTail.rotation.y = Math.sin(animTime * 24) * 0.6;
    } else if (state.playerState === 'Falling') {
      if (mixer) {
        bodyPivot.rotation.x = Math.min(0.85, state.splashTimer * 1.9);
      } else {
        bodyPivot.rotation.x = animTime * 11;
        bodyPivot.rotation.z = animTime * 7;
      }
      leftArm.rotation.z = 1.4;
      rightArm.rotation.z = -1.4;
      leftLeg.rotation.x = Math.sin(animTime * 20) * 0.8;
      rightLeg.rotation.x = -Math.sin(animTime * 20) * 0.8;
    } else if (state.playerState === 'Cleared') {
      if (state.clearTimer < 0.55) {
        // Heroic airborne victory leap toward the Torii platform
        const t = state.arcProgress;
        bodyPivot.rotation.x = 0.36 * (1 - t);
        const stretch = 1 + Math.sin(t * Math.PI) * 0.16;
        bodyPivot.scale.set(1 / Math.sqrt(stretch), stretch, 1 / Math.sqrt(stretch));
        leftArm.rotation.z = 1.9;
        rightArm.rotation.z = -1.9;
        leftLeg.rotation.x = 0.55;
        rightLeg.rotation.x = -0.65;
        scarfTail.rotation.x = 0.65;
      } else {
        // Joyful celebratory fist-pump hop under the Torii gate
        const ct = state.clearTimer - 0.55;
        const bounce = Math.abs(Math.sin(ct * 7.2)) * 0.28;
        bodyPivot.position.y = bounce;
        bodyPivot.rotation.y = Math.PI + Math.sin(ct * 2.5) * 0.25;
        leftArm.rotation.z = 2.6 + Math.sin(ct * 14) * 0.18;
        rightArm.rotation.z = -2.6 - Math.sin(ct * 14) * 0.18;
      }
    }
    if (mixer) {
      if (state.playerState === 'Airborne') {
        const newLeap = lastPlayerState !== 'Airborne' || state.targetStoneId !== lastTargetStoneId;
        playClip('Leap', newLeap);
      } else if (state.playerState === 'Wobbling') {
        playClip('Wobble', lastPlayerState !== 'Wobbling');
      } else if (state.playerState === 'Falling') {
        playClip('Splash', lastPlayerState !== 'Falling');
      } else if (echoHopTimer <= 0) {
        playClip(null);
      }
      mixer.update(dt);
    }
    lastPlayerState = state.playerState;
    lastTargetStoneId = state.targetStoneId;
  };

  const loadCustomGlb = (url: string): void => {
    const loader = new GLTFLoader();
    loader.load(
      url,
      (gltf) => {
        const model = gltf.scene;
        const box = new THREE.Box3().setFromObject(model);
        const h = Math.max(0.01, box.max.y - box.min.y);
        const scale = 1.55 / h;
        model.scale.setScalar(scale);
        model.position.y = -box.min.y * scale;
        glbScarfMats = [];
        model.traverse((obj) => {
          const mesh = obj as THREE.Mesh;
          if (mesh.isMesh) {
            obj.castShadow = true;
            obj.receiveShadow = true;
            obj.frustumCulled = false;
            const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
            for (const m of mats) {
              const std = m as THREE.MeshStandardMaterial;
              if (std && std.name === 'red' && std.color) {
                glbScarfMats.push(std);
                std.color.setHex(currentScarfHex);
              }
            }
          }
        });
        bodyPivot.clear();
        bodyPivot.add(model);

        if (gltf.animations && gltf.animations.length > 0) {
          mixer = new THREE.AnimationMixer(model);
          for (const clip of gltf.animations) {
            if (clip.name === 'Leap' || clip.name === 'Wobble' || clip.name === 'Splash') {
              actions[clip.name] = mixer.clipAction(clip);
            }
          }
        }
      },
      undefined,
      () => {
        // Optional drop-in GLB not present; keep procedural runner cleanly
      }
    );
  };

  return { root, loadCustomGlb, setScarfColor, triggerEchoHop, update };
}
