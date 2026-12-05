import { Quaternion, Vector3 } from "three";

// Calibrated on the skinned fingertips of the two starter drivers. Each pose
// offsets the middle knuckle from the moving handle in cabin metres. The five
// keys span the pull in quarters, with the thumb pad on the release face.
// Base rotations are local rotation vectors. Curl angles are in radians.
function rotationVector(x: number, y: number, z: number) {
  const axis = new Vector3(x, y, z);
  const angle = axis.length();
  return new Quaternion().setFromAxisAngle(axis.normalize(), angle);
}

function finger(x: number, y: number, z: number, middle: number, tip: number) {
  return { base: rotationVector(x, y, z), curl: [middle, tip] };
}

const BRAKE_GRIP = [
  {
    offset: new Vector3(-.01692, .03332, .05261),
    thumb: finger(-1.27465, -.5498, -.83342, .89905, .39558),
    index: finger(-.19596, -1.21352, .13455, -.06232, .25852),
    middle: finger(-.62902, -.66546, .04214, -.4338, .07902),
    ring: finger(-.15075, -.60337, -.01242, -.23664, -.06114),
    pinky: finger(-.05566, -.31926, .02875, .1725, .11992),
  },
  {
    offset: new Vector3(-.01706, .03935, .04543),
    thumb: finger(-.89487, -.52979, -.5361, .82655, .36368),
    index: finger(-.21627, -1.18821, .15132, -.06164, .26231),
    middle: finger(-.62391, -.64595, .08002, -.42691, .08407),
    ring: finger(-.12857, -.56225, -.00736, -.24552, -.07046),
    pinky: finger(-.05412, -.29168, .0428, .18104, .12535),
  },
  {
    offset: new Vector3(-.02002, .04729, .05414),
    thumb: finger(-1.06384, -.2687, -.84319, 1.3067, .57495),
    index: finger(-.30368, -1.07352, .16069, -.06351, .25509),
    middle: finger(-.51992, -.57557, .10115, -.40225, .09176),
    ring: finger(-.09276, -.47986, .00843, -.25335, -.08283),
    pinky: finger(-.05295, -.24889, .06668, .19289, .13323),
  },
  {
    offset: new Vector3(-.02135, .0519, .05668),
    thumb: finger(-1.3728, -.31008, -1.2734, 1.4, .616),
    index: finger(-.36934, -.9905, .14335, -.06494, .24926),
    middle: finger(-.42944, -.46885, .13776, -.38208, .0996),
    ring: finger(-.06301, -.40825, .02516, -.25673, -.09259),
    pinky: finger(-.04897, -.21343, .08533, .20297, .14001),
  },
  {
    offset: new Vector3(-.02623, .05345, .05523),
    thumb: finger(-1.28693, -.21731, -1.01535, 1.31558, .57886),
    index: finger(-.40474, -.94567, .14103, -.06566, .24642),
    middle: finger(-.40279, -.40476, .19729, -.35608, .10456),
    ring: finger(-.04681, -.36933, .03147, -.26188, -.10018),
    pinky: finger(-.04848, -.19217, .09905, .20799, .14377),
  },
];
const ROOK_BRAKE_GRIP = [
  {
    offset: new Vector3(-.01712, .02909, .04873),
    thumb: finger(-.83505, -.63231, -.35109, .75601, .33264),
    index: finger(.23393, -.33384, -.55808, -.32787, -.06474),
    middle: finger(-.47229, -.76769, -.12942, -.35646, .01812),
    ring: finger(.12397, -.2716, -.37575, -.34013, -.04848),
    pinky: finger(.01252, -.16855, -.00244, .04165, -.06708),
  },
  {
    offset: new Vector3(-.0163, .03484, .04486),
    thumb: finger(-.34263, -.48959, -.10148, .77683, .34181),
    index: finger(.23445, -.30417, -.55389, -.32951, -.06427),
    middle: finger(-.45941, -.85207, -.1388, -.63748, -.00499),
    ring: finger(.06521, -.22335, -.32117, -.37525, -.08035),
    pinky: finger(.01125, -.13037, -.00395, .06839, -.05755),
  },
  {
    offset: new Vector3(-.0195, .04319, .05377),
    thumb: finger(-.68218, -.28643, -.36637, 1.30827, .57564),
    index: finger(.24038, -.30794, -.52912, -.33445, -.06307),
    middle: finger(-.26808, -.58525, .02925, -.61364, -.03267),
    ring: finger(-.01316, -.13802, -.24016, -.42533, -.13094),
    pinky: finger(.00072, -.07032, .01347, .1, -.04601),
  },
  {
    offset: new Vector3(-.02173, .0471, .05036),
    thumb: finger(-1.20339, -.49191, -.86348, 1.32216, .58175),
    index: finger(.21229, -.32794, -.4997, -.33897, -.06192),
    middle: finger(-.06285, -.27116, .01435, -.64367, -.05254),
    ring: finger(-.0401, -.0796, -.17312, -.44737, -.1653),
    pinky: finger(-.01192, -.03158, .03474, .12117, -.03571),
  },
  {
    offset: new Vector3(-.02802, .03886, .04635),
    thumb: finger(-1.36783, -.41342, -1.30047, 1.4, .616),
    index: finger(.20292, -.33448, -.48414, -.34131, -.0613),
    middle: finger(-.01245, -.12462, .07235, -.67059, -.06207),
    ring: finger(-.07118, -.05603, -.07507, -.41006, -.16005),
    pinky: finger(-.02964, -.00377, .0931, .11075, -.03733),
  },
];

// Additive clearance while the fingertips pass the lip of the handle.
// This pose has zero weight at either lever.
const VESPER_CLEARANCE = {
  offset: new Vector3(.00133, -.00038, .00405),
  thumb: { base: rotationVector(0, 0, 0), curl: [0, 0, 0] },
  index: { base: rotationVector(0, 0, 0), curl: [.06308, .07, .04466] },
  middle: { base: rotationVector(.11518, -.15965, -.04766), curl: [.18787, -.16683, -.05726] },
  ring: { base: rotationVector(.09776, -.05159, -.04976), curl: [.16574, -.20917, -.15398] },
  pinky: { base: rotationVector(.03979, -.0475, -.05145), curl: [0, 0, 0] },
};
const ROOK_CLEARANCE = {
  offset: new Vector3(.00292, -.00891, .00239),
  thumb: { base: rotationVector(0, 0, 0), curl: [0, 0, 0] },
  index: { base: rotationVector(-.51795, -.41492, .14554), curl: [.08469, .55745, .21785] },
  middle: { base: rotationVector(.20141, -.14879, -.0763), curl: [.26437, -.15691, -.09487] },
  ring: { base: rotationVector(.25993, -.10374, -.16054), curl: [0, 0, 0] },
  pinky: { base: rotationVector(.112, -.108, -.12912), curl: [0, 0, 0] },
};

const VESPER_HAND = new Quaternion(.06182, -.30556, .27114, .91066).normalize();
const ROOK_HAND = new Quaternion(.07584, -.30327, .32744, .89166).normalize();

export const brzLeverGrip = {
  vesper: { rotation: VESPER_HAND, clearance: VESPER_CLEARANCE, brake: BRAKE_GRIP },
  rook: { rotation: ROOK_HAND, clearance: ROOK_CLEARANCE, brake: ROOK_BRAKE_GRIP },
};
