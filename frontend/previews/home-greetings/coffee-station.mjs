import { servingSlots, stationZ } from "./motion.mjs";

export const trayRadius = .302, tableRadius = .368;
export const trayThickness = .018;

// Local origins are the counter, retractable dispenser and tray top.
// Box sizes are full lengths in metres, shared by both preview renderers.
export function coffeeStation(box) {
  const pine = 0xad7041, walnut = 0x683f2c, brass = 0xd9a75d, jade = 0x215555, enamel = 0xefe3c8;
  const part = (group, x, y, z, w, h, d, color) => box(group, [w,h,d], [x,y,z], color);
  const bench = (...a) => part("bench", ...a);
  const rack = (...a) => part("rack", ...a);
  const tray = (...a) => part("tray", ...a);
  bench(.184,.895,stationZ,1.008,.046,.84,pine);
  bench(.249,.445,stationZ,.754,.854,.78,jade);
  bench(.249,.036,stationZ,.694,.072,.71,walnut);
  for (const side of [-1,1]) {
    bench(-.132,.453,stationZ + .19*side,.012,.735,.366,0x35736b);
    bench(-.152,.717,stationZ + .063*side,.032,.025,.071,brass);
  }
  bench(.49,1.175,stationZ,.348,.514,.55,jade);
  bench(.29,1.185,stationZ,.068,.044,.296,0x173536);
  bench(.453,1.433,stationZ,.438,.034,.567,brass);
  rack(.172,.139,.31,.149,.143,.096,0x172f32);
  rack(.094,.146,.29,.012,.038,.039,brass);
  rack(.242,.116,.262,.034,.168,.158,jade);
  bench(.301,1.5,stationZ,.099,.137,.516,0x173536);
  bench(.301,1.571,stationZ,.139,.02,.55,walnut);
  for (const side of [-1,1]) {
    rack(-.245,.066,.13*side,.014,.02,.016,brass);
    bench(.301,1.507,stationZ+.26*side,.056,.09,.006,walnut);
  }
  rack(-.245,.089,0,.012,.04,.148,0x14292c);
  for (const z of [-.049,-.017,.017,.049]) rack(-.253,.092,z,.006,.012,.017,0xffd197);
  for (const [x,z] of servingSlots) rack(x,.027,z,.056,.023,.051,brass);
  rack(.017,.08,0,.514,.088,.381,jade);
  rack(.017,.122,0,.526,.012,.39,brass);
  rack(.017,.036,0,.509,.008,.382,enamel);
  for (const [x,z] of servingSlots) rack(x,.018,z,.026,.036,.026,0x333635);
  // The grip centres stay fixed over the new circular tray.
  for (const side of [-1,1]) {
    for (const end of [.186,.285]) tray(-.012,.04,end*side,.016,.08,.012,brass);
    tray(-.012,.081,.259*side,.0135,.0135,.173,0x382b22);
  }
}
