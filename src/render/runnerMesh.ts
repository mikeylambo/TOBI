import * as THREE from 'three';
import type { GameState, StoneNode } from '../sim/types';

export interface RunnerRig {
  root: THREE.Group;
  update(state: Readonly<GameState>, stonesById: Map<number, StoneNode>, dt: number): void;
}

export function createRunnerMesh(): RunnerRig {
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const tunicMat = new THREE.MeshStandardMaterial({ color: 0x222938, roughness: 0.65 });
  const accentMat = new THREE.MeshStandardMaterial({ color: 0xf4f1ea, roughness: 0.6 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xf0c7a4, roughness: 0.7 });
  const leftShoeMat = new THREE.MeshStandardMaterial({ color: 0x1e7f8c, roughness: 0.5 });
  const rightShoeMat = new THREE.MeshStandardMaterial({ color: 0xd96b43, roughness: 0.5 });

  // Torso
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.58, 0.28), tunicMat);
  torso.position.y = 0.88;
  torso.castShadow = true;
  bodyPivot.add(torso);

  // Scarf / collar accent
  const scarf = new THREE.Mesh(new THREE.BoxGeometry(0.50, 0.12, 0.32), accentMat);
  scarf.position.y = 1.15;
  scarf.castShadow = true;
  bodyPivot.add(scarf);

  // Head
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.32, 0.32), skinMat);
  head.position.y = 1.38;
  head.castShadow = true;
  bodyPivot.add(head);

  // Headband
  const band = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.08, 0.34), rightShoeMat);
  band.position.y = 1.44;
  bodyPivot.add(band);

  // Arms
  const makeArm = (x: number): THREE.Group => {
    const arm = new THREE.Group();
    arm.position.set(x, 1.12, 0);
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.46, 0.14), tunicMat);
    mesh.position.y = -0.2;
    mesh.castShadow = true;
    arm.add(mesh);
    bodyPivot.add(arm);
    return arm;
  };
  const leftArm = makeArm(-0.31);
  const rightArm = makeArm(0.31);

  // Legs + distinct L/R shoes
  const makeLeg = (x: number, shoeMat: THREE.Material): THREE.Group => {
    const leg = new THREE.Group();
    leg.position.set(x, 0.58, 0);
    const limb = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.44, 0.16), tunicMat);
    limb.position.y = -0.22;
    limb.castShadow = true;
    leg.add(limb);

    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.13, 0.32), shoeMat);
    shoe.position.set(0, -0.49, 0.06);
    shoe.castShadow = true;
    leg.add(shoe);

    bodyPivot.add(leg);
    return leg;
  };
  const leftLeg = makeLeg(-0.14, leftShoeMat);
  const rightLeg = makeLeg(0.14, rightShoeMat);

  let animTime = 0;

  const update = (
    state: Readonly<GameState>,
    stonesById: Map<number, StoneNode>,
    dt: number
  ): void => {
    animTime += dt;
    root.position.set(state.playerX, state.playerY, state.playerZ);

    // Reset transforms
    bodyPivot.position.set(0, 0, 0);
    bodyPivot.rotation.set(0, 0, 0);
    bodyPivot.scale.set(1, 1, 1);
    leftArm.rotation.set(0, 0, 0);
    rightArm.rotation.set(0, 0, 0);
    leftLeg.rotation.set(0, 0, 0);
    rightLeg.rotation.set(0, 0, 0);
    leftLeg.position.set(-0.14, 0.58, 0);
    rightLeg.position.set(0.14, 0.58, 0);

    if (state.playerState === 'BankIdle' || state.playerState === 'Grounded') {
      const breath = Math.sin(animTime * 3.4) * 0.025;
      bodyPivot.position.y = breath;
      leftArm.rotation.z = 0.12 + breath;
      rightArm.rotation.z = -0.12 - breath;
    } else if (state.playerState === 'Airborne') {
      const t = Math.min(1, state.arcProgress);
      const lean = 0.28 + (state.flowMultiplier - 1) * 0.07;
      bodyPivot.rotation.x = lean;
      const stretch = 1 + Math.sin(t * Math.PI) * 0.12;
      bodyPivot.scale.set(1 / Math.sqrt(stretch), stretch, 1 / Math.sqrt(stretch));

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
      // Procedural 2-foot stretch pinning left/right feet toward back & front stones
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
      const sway = Math.sin(animTime * 24) * 0.38;
      bodyPivot.rotation.z = sway;
      leftArm.rotation.x = animTime * 18;
      rightArm.rotation.x = -animTime * 18;
      leftArm.rotation.z = 0.7;
      rightArm.rotation.z = -0.7;
    } else if (state.playerState === 'Falling') {
      bodyPivot.rotation.x = animTime * 11;
      bodyPivot.rotation.z = animTime * 7;
      leftArm.rotation.z = 1.4;
      rightArm.rotation.z = -1.4;
      leftLeg.rotation.x = Math.sin(animTime * 20) * 0.8;
      rightLeg.rotation.x = -Math.sin(animTime * 20) * 0.8;
    } else if (state.playerState === 'Cleared') {
      const bounce = Math.abs(Math.sin(animTime * 6.5)) * 0.22;
      bodyPivot.position.y = bounce;
      leftArm.rotation.z = 2.5;
      rightArm.rotation.z = -2.5;
    }
  };

  return { root, update };
}
