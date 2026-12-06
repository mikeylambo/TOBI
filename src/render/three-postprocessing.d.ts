declare module 'three/addons/postprocessing/EffectComposer.js' {
  import type * as THREE from 'three';
  export class EffectComposer {
    constructor(renderer: THREE.WebGLRenderer);
    addPass(pass: unknown): void;
    render(deltaTime?: number): void;
    setSize(width: number, height: number): void;
    dispose(): void;
  }
}

declare module 'three/addons/postprocessing/RenderPass.js' {
  import type * as THREE from 'three';
  export class RenderPass {
    constructor(scene: THREE.Scene, camera: THREE.Camera);
  }
}

declare module 'three/addons/postprocessing/UnrealBloomPass.js' {
  import type * as THREE from 'three';
  export class UnrealBloomPass {
    resolution: THREE.Vector2;
    constructor(resolution: THREE.Vector2, strength: number, radius: number, threshold: number);
  }
}

declare module 'three/addons/postprocessing/OutputPass.js' {
  export class OutputPass {
    constructor();
  }
}

declare module 'three/addons/loaders/GLTFLoader.js' {
  import type * as THREE from 'three';
  export interface GLTFResult {
    scene: THREE.Group;
    animations?: THREE.AnimationClip[];
  }
  export class GLTFLoader {
    load(
      url: string,
      onLoad: (gltf: GLTFResult) => void,
      onProgress?: (event: ProgressEvent) => void,
      onError?: (err: unknown) => void
    ): void;
  }
}
