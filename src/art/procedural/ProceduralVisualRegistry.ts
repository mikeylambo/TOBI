import * as THREE from "three";

export interface ProceduralVisualContext {
  key: string;
  anchor?: THREE.Object3D;
  metadata?: Readonly<Record<string, unknown>>;
}

export interface VisualRegistration<TVisual, TContext> {
  create: (context: TContext) => TVisual;
  dispose?: (visual: TVisual) => void;
}

export type ProceduralVisualRegistration = VisualRegistration<THREE.Group, ProceduralVisualContext>;

function createLocalVisualRegistry<TVisual, TContext>() {
  const entries = new Map<string, VisualRegistration<TVisual, TContext>>();
  return {
    register(key: string, reg: VisualRegistration<TVisual, TContext>): void {
      entries.set(key, reg);
    },
    replace(key: string, reg: VisualRegistration<TVisual, TContext>): void {
      entries.set(key, reg);
    },
    get(key: string): VisualRegistration<TVisual, TContext> | undefined {
      return entries.get(key);
    },
    keys(): string[] {
      return Array.from(entries.keys());
    },
    create(key: string, context: TContext): { visual: TVisual; dispose(): void } | undefined {
      const reg = entries.get(key);
      if (!reg) return undefined;
      const visual = reg.create(context);
      return {
        visual,
        dispose: () => reg.dispose?.(visual),
      };
    },
  };
}

export const proceduralVisuals = createLocalVisualRegistry<THREE.Group, ProceduralVisualContext>();

export function registerProceduralVisual(key: string, registration: ProceduralVisualRegistration): void {
  proceduralVisuals.register(key, registration);
}

export function replaceProceduralVisual(key: string, registration: ProceduralVisualRegistration): void {
  proceduralVisuals.replace(key, registration);
}
