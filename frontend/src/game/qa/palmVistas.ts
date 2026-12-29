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
  exit: { title:"Exit 5A north", eye:[7162.2,5.4,14934], aim:[7143,6.6,14852], focus:[7141,14884], fov:49 },
  climb: { title:"Climb to Palm", eye:[7159,7.8,14797], aim:[7159,12,14674], focus:[7160,14710], fov:43 },
  signal: { title:"Northbound signal", eye:[7161.825,12.29,14693], aim:[7155,13,14648], focus:[7160,14660], fov:55 },
  return: { title:"Palm looking west", eye:[7195,11.52,14652], aim:[7145,14,14649], focus:[7125,14655], fov:49 },
  north: { title:"Stacked bridges", eye:[7101.425,4.47,14726], aim:[7085,7.4,14641], focus:[7088,14660], fov:42 },
  under: { title:"Main Street sign", eye:[7093.3,4.27,14686], aim:[7087,7.2,14651], focus:[7088,14660], fov:60 },
  side: { title:"Ramp hillside", eye:[7085.2,4.32,14540], aim:[7107,8.5,14541], focus:[7081,14575], fov:61 },
  reverse: { title:"Looking back", eye:[7079.8,4.52,14531], aim:[7087,7.9,14631], focus:[7086,14632], fov:50 },
  merge: { title:"I-5 north merge", eye:[7104,8.08,14421], aim:[7080,6.7,14296], focus:[7062,14300], fov:43 },
  saturn: { title:"Saturn Boulevard", eye:[6565,5.7,14652], aim:[6502,1.8,14652], focus:[6516,14660], fov:44 },
} satisfies Record<string,Vista>;
export type PalmVista = keyof typeof palmVistas;
export const palmViews = Object.keys(palmVistas) as PalmVista[];
export type CameraMode = "chase" | PalmVista;
