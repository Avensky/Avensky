type Vista = {
  title: string;
  eye: [number,number,number];
  aim: [number,number,number];
  focus: [number,number];
  fov: number;
};

// +X looks east, +Z looks south. Keep the lens inside or immediately
// alongside the public right of way, with the stream centered on the subject.
export const palmVistas = {
  east: { title:"Palm looking east", eye:[6888,12.65,14661.65], aim:[7030,13.6,14660], focus:[7000,14659], fov:44 },
  overview: { title:"Interchange overview", eye:[6840,120,14812], aim:[6997,10,14640], focus:[6980,14659], fov:50 },
  bridge: { title:"On the overpass", eye:[7004,13.38,14663.6], aim:[7052,12.7,14674], focus:[7052,14659], fov:56 },
  freeway: { title:"I-5 below Palm", eye:[7043,14.15,14674.25], aim:[7085,4.2,14733], focus:[7079,14727], fov:58 },
  garden: { title:"Bike path", eye:[6943,12.3,14671.8], aim:[6973,11.5,14680.2], focus:[6982,14677], fov:54 },
  split: { title:"Freeway lanes", eye:[6655,8.65,14674], aim:[6754,6.5,14665], focus:[6730,14658], fov:40 },
  saturn: { title:"Saturn Boulevard", eye:[6565,5.7,14652], aim:[6502,1.8,14652], focus:[6516,14660], fov:44 },
} satisfies Record<string,Vista>;
export type PalmVista = keyof typeof palmVistas;
export const palmViews = Object.keys(palmVistas) as PalmVista[];
export type CameraMode = "chase" | PalmVista;
