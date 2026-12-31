// Authored in vehicle-local metres. Mesh names and topology must match before binding.
export type PanelMask = true | string | readonly (readonly [number, number])[];
export interface FleetPanelSurface {
  mesh: string;
  material: string;
  vertices: number;
  indices: number;
  doorSplitIndices?: number;
  coords: string;
  hood?: PanelMask;
  trunk?: PanelMask;
}
export type PanelFrame = readonly [center: number, halfWidth: number, length: number, floor: number];
export interface FleetPanelFit {
  surfaces: readonly FleetPanelSurface[];
  hood?: PanelFrame;
  trunk?: PanelFrame;
  rearLabel?: 'Hatch' | 'Tailgate' | 'Rear deck' | 'Trunk';
  rearVertical?: boolean;
}
