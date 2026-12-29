// Only digests and image bindings belong in the public client. Source GLBs stay private.
type PinnedImage = {
  size: number; width: number; height: number; sha256: string;
  role: "map" | "normalMap"; alpha: "BLEND" | "OPAQUE";
};

export const sharedImages: PinnedImage[] = [
  { size: 345813, width: 800, height: 800, role: "map", alpha: "BLEND",
    sha256: "0321c10aa589de1a442d14f89ef9a62db4adf2c89dbf2a444b4cb8a14e00edd3" },
  { size: 212323, width: 800, height: 800, role: "map", alpha: "BLEND",
    sha256: "d871556d73367190500045a312dd375b755db6b6778a44f1d1823033f445ade7" },
  { size: 178342, width: 800, height: 800, role: "map", alpha: "BLEND",
    sha256: "214ccb8e1353f464eff9c92ddf166e841630bfe82f9e65e7eb9694acfdd00caf" },
  { size: 179974, width: 800, height: 800, role: "map", alpha: "BLEND",
    sha256: "b2636768d2f716b06121b46ea78cab1cde190a6e9770f3a8a345c41c51ee2f1d" },
  { size: 75644, width: 512, height: 512, role: "map", alpha: "BLEND",
    sha256: "496f8f7a764510916ba887a1da02c7bf9e333a7e8de4fd68e399f75d6acaf3ce" },
  { size: 5010, width: 400, height: 400, role: "map", alpha: "OPAQUE",
    sha256: "5fc8687b5c7fc0180acdca49a287832e41eeab9ec87e27663189aae414dd5611" },
  { size: 103473, width: 512, height: 512, role: "map", alpha: "BLEND",
    sha256: "c7346441c053ae7dbe5357094d20609537da5a15a803f21fb40f74b4159dfb2a" },
  { size: 166489, width: 512, height: 512, role: "normalMap", alpha: "BLEND",
    sha256: "26153d6449b00502b0bc2669a44233b5d66524c45423c0e9d31d7556de9f95d0" },
  { size: 216873, width: 512, height: 512, role: "normalMap", alpha: "BLEND",
    sha256: "807dc74fceac1c5a547c91b5742f1f249503eab39d669b626524ed51c35fa8f6" },
  { size: 178918, width: 512, height: 512, role: "normalMap", alpha: "BLEND",
    sha256: "50c63fea4b84797bfbf489eae4428be4d481acd3077134a5b90f079dc4f9f5d2" },
  { size: 80890, width: 512, height: 512, role: "normalMap", alpha: "BLEND",
    sha256: "68577a82a20a9528f6380353feae6ec41927bdfdfe91900818a8a6c7c979aaa5" },
  { size: 227380, width: 512, height: 512, role: "map", alpha: "BLEND",
    sha256: "31ff79b23e2d6a0e381ff0c56a86f12db7db3487b26560c408acbaad4582b52c" },
  { size: 199433, width: 512, height: 512, role: "map", alpha: "BLEND",
    sha256: "c8c469bed60653806240812d144ed764ff35d24280e8360cbfa3721ce60f76d5" },
  { size: 14567, width: 256, height: 256, role: "normalMap", alpha: "OPAQUE",
    sha256: "169a78b7d5eda465461a166a85886e0ce42a471e4e0de3442e2b614808bc98eb" },
  { size: 15612, width: 401, height: 401, role: "map", alpha: "BLEND",
    sha256: "913b9b92bc9a1175d97087db8f54f998c78c79811fe185a21b4fb1836fbc4274" },
  { size: 70930, width: 400, height: 400, role: "map", alpha: "BLEND",
    sha256: "09b5985d854a70320bc262020d125a43225c671cc5ab009a48723c6b2ea53ce4" },
  { size: 53081, width: 534, height: 534, role: "map", alpha: "BLEND",
    sha256: "6a67302a61f98aac6fa5853f534270abe0be6e20a6185c6c6417b9838a33b8aa" },
  { size: 116374, width: 512, height: 512, role: "normalMap", alpha: "OPAQUE",
    sha256: "3149785ae552af4a38415b6e03eda7e33a988e0af63250f9f9a5eb23157fb3bc" },
  { size: 26578, width: 256, height: 256, role: "map", alpha: "BLEND",
    sha256: "77025f501d864dc0d6c577330b256c17737a0021b5e94abc10d0c0396b29897d" },
  { size: 10300, width: 512, height: 256, role: "map", alpha: "BLEND",
    sha256: "0ac8170c4f1fb874964c5aa72e13b703cb358795e152bfa48ea3238591274178" },
  { size: 8590, width: 400, height: 100, role: "map", alpha: "BLEND",
    sha256: "6677c83425b7c99c78854d78875d0a598f4a159c3b357738ccb41b13a8f38f01" },
  { size: 15500, width: 256, height: 256, role: "normalMap", alpha: "BLEND",
    sha256: "7653da5402b2435e91d691ef28b5172d38a828b27b1508ef1633df41fc20f1ac" },
  { size: 50386, width: 256, height: 256, role: "map", alpha: "BLEND",
    sha256: "31de44560d2e6ce6e872c9c5ec32ac5919f7a27295c688f0d3b0e7d99901c0e2" },
  { size: 5382, width: 256, height: 256, role: "map", alpha: "BLEND",
    sha256: "2c24b0144f84aeb7ba2c28c1841fb79d114b2bad424ba6b5577ed5ca6dc56f9f" },
  { size: 16526, width: 128, height: 128, role: "map", alpha: "BLEND",
    sha256: "d38c033a22471ead84e03b6b2577c7859f6e5406b9e717cb118f2d142454d71d" },
];

export type SharedSlot = [image: number, pin: number, bindings: [texture: number, material: number][]];
export type SharedLayout = { id: string; count: number; first: number; slots: SharedSlot[] };

// The loader only supplies a directory. Count and first view select a candidate
// layout. Each image still needs its own binding, byte length and SHA-256 checks.
export const sharedLayouts: SharedLayout[] = [
  { id: "review-gr86-zn8-pandem-v1", count: 41, first: 274,
    slots: [
      [11, 0, [[12, 13]]], [23, 1, [[24, 19]]], [24, 2, [[26, 20]]], [28, 3, [[30, 22]]],
      [2, 4, [[2, 3]]], [7, 5, [[8, 10]]], [5, 6, [[6, 7]]], [10, 7, [[11, 13]]],
      [14, 8, [[15, 15]]], [18, 9, [[19, 17]]], [22, 10, [[23, 19], [25, 20]]], [39, 11, [[41, 28]]],
      [40, 12, [[42, 33]]], [29, 13, [[31, 23]]], [19, 14, [[20, 17]]], [15, 15, [[16, 15]]],
      [3, 18, [[3, 4]]], [0, 20, [[0, 0]]],
    ] },
  { id: "review-gr86-zn8-xeno-rz", count: 44, first: 300,
    slots: [
      [10, 0, [[10, 9]]], [25, 1, [[25, 19]]], [26, 2, [[27, 20]]], [29, 3, [[30, 22]]],
      [3, 4, [[3, 4]]], [21, 5, [[21, 16]]], [7, 6, [[7, 7]]], [9, 7, [[9, 9]]],
      [13, 8, [[13, 11]]], [17, 9, [[17, 13]]], [24, 10, [[24, 19], [26, 20]]], [38, 11, [[39, 27]]],
      [41, 12, [[42, 34]]], [22, 13, [[22, 17]]], [18, 14, [[18, 13]]], [14, 15, [[14, 11]]],
      [5, 16, [[5, 5]]], [6, 17, [[6, 6]]], [2, 18, [[2, 3]]], [39, 19, [[40, 28]]],
      [0, 20, [[0, 0]]], [4, 21, [[4, 5]]], [8, 22, [[8, 8]]], [40, 24, [[41, 29]]],
    ] },
  { id: "review-gr86-zn8-xeno-wide", count: 44, first: 309,
    slots: [
      [10, 0, [[11, 10]]], [25, 1, [[26, 19]]], [26, 2, [[28, 20]]], [29, 3, [[31, 22]]],
      [3, 4, [[3, 4]]], [21, 5, [[22, 17]]], [7, 6, [[8, 8]]], [9, 7, [[10, 10]]],
      [13, 8, [[14, 12]]], [17, 9, [[18, 14]]], [24, 10, [[25, 19], [27, 20]]], [38, 11, [[40, 27]]],
      [41, 12, [[43, 35]]], [22, 13, [[23, 18]]], [18, 14, [[19, 14]]], [14, 15, [[15, 12]]],
      [5, 16, [[5, 5]]], [6, 17, [[6, 6], [7, 7]]], [2, 18, [[2, 3]]], [39, 19, [[41, 28]]],
      [0, 20, [[0, 0]]], [4, 21, [[4, 5]]], [8, 22, [[9, 9]]], [40, 24, [[42, 30]]],
    ] },
  { id: "review-gr-supra-lb-silhouette", count: 33, first: 189,
    slots: [
      [20, 13, [[20, 13]]],
    ] },
  { id: "review-gr-supra-a91-cf", count: 41, first: 263,
    slots: [
      [8, 4, [[9, 5]]], [14, 5, [[16, 9]]], [22, 13, [[25, 16]]], [2, 20, [[3, 2]]],
    ] },
  { id: "review-supra-jza80-varis", count: 19, first: 180,
    slots: [
      [4, 13, [[4, 4]]], [8, 23, [[8, 9]]],
    ] },
  { id: "review-supra-jza80-versus", count: 33, first: 179,
    slots: [
      [3, 5, [[3, 3]]],
    ] },
  { id: "review-supra-jza80-bomex", count: 29, first: 151,
    slots: [
      [2, 13, [[2, 3]]], [4, 23, [[4, 4]]],
    ] },
];
