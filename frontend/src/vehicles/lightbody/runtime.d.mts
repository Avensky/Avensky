import type { Object3D, SpotLight, ColorRepresentation } from "three";
export function prepareLightbody(root: Object3D, extra: Object3D[], tint: { color: ColorRepresentation; opacity: number }): () => void;
export function driveLights(root: Object3D, state: {
  headlights: boolean; high: boolean; brake: boolean; reverse: boolean;
  left: boolean; right: boolean; speed: number;
}): boolean;
export function bindFocus(lamps: SpotLight[]): {
  apply(upgraded: boolean, high: boolean): void;
  dispose(): void;
};
