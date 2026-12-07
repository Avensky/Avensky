import type { StagingScenery } from "./stagingScenery.ts";

export const torreyPine = "stage-tree-pine-torrey";
export const torreyBluffPine = "stage-tree-pine-torrey-bluff";
export const isTorreyPine = (piece: string) => piece === torreyPine || piece === torreyBluffPine;

// Original portable trees share the photographed conifer spray and bark atlas with other scenic stands.
export const torreyPinePieces: StagingScenery[] = [
  { id: torreyPine, label: "Torrey pine", kind: "tree", urls: [], origin: [0,0,0], rawSize: [1,1,1],
    size: [12.2, 10.1, 11.2], parts: [{shape:"box",position:[0,.15,0],size:[.042,.30,.044]}] },
  { id: torreyBluffPine, label: "Torrey pine · windswept bluff", kind: "tree", urls: [], origin: [0,0,0], rawSize: [1,1,1],
    size: [14.4, 8.5, 10.9], parts: [{shape:"box",position:[0,.13,0],size:[.039,.26,.046]}] },
];
