import type { Piece, V3 } from "../document/layoutDocument.ts";

// Keep the existing ID on authored and generated straight impact sections.
export const straight = "highway-guardrail";
export const fenceShapes = [
  [straight, "fence_01", 0],
  ["rail-bend-a", "fence_01_bend", 12],
  ["rail-bend-b", "fence_02_bend", 15],
  ["rail-return-a", "fence_01_rounded", 3],
  ["rail-return-b", "fence_02_rounded", 6],
  ["rail-terminal", "fence_end", 9],
  ["rail-cap", "fence_attach", null],
  ["rail-cap-a", "fence_rounded_attach_01", null],
  ["rail-cap-b", "fence_rounded_attach_002", null],
] as const;
const ids = new Set<string>(fenceShapes.map(([id]) => id));
export const isFence = (id: string) => ids.has(id);

function rail(id: string, label: string, width: number, depth: number, bend = 0): Piece {
  const posts = width > 1 ? [-.46, 0, .46] : [];
  const curve = (x: number) => bend * (.24 - Math.abs(x));
  const sections = bend ? 7 : 1;
  return {id, label, category:"road-rails", collection:"Road Fence Kit", color:"#9da9aa",
    description:"Roadside barrier · place at road height and rotate along the shoulder.",
    size:[width,1.05,depth],
    parts:[
      ...Array.from({length:sections}, (_,i) => {
        const x = (i+.5)/sections-.5;
        return {shape:"box" as const,position:[x,.68,curve(x)] as V3,
          size:[1/sections,.37,bend ? .45 : .9] as V3};
      }),
      ...posts.map(x=>({shape:"box" as const,position:[x,.4,curve(x)-.17] as V3,
        size:[.043,.8,.32] as V3,solid:false})),
    ]};
}
export const fencePieces = [
  rail("rail-bend-a","Outside bend",3.6,.72,1),
  rail("rail-bend-b","Inside bend",3.6,.72,-1),
  rail("rail-return-a","Single return",3.6,.49),
  rail("rail-return-b","Double return",3.6,.49),
  rail("rail-terminal","End panel",3.6,.4),
  rail("rail-cap","Flat cap",.45,.18),
  rail("rail-cap-a","Right cap",.43,.42),
  rail("rail-cap-b","Left cap",.43,.42),
];
