import type { Object3D } from "three";

type Corner = {
  definition: { center: readonly number[]; steers: boolean };
  pivot: Object3D;
};

export function bindLightbodySuspension(root: Object3D, rolling: readonly Corner[]): {
  sample(pivot: Object3D): void;
  update(): void;
  dispose(): void;
} | undefined;
