import { Mesh, MeshStandardMaterial, type Object3D } from "three";

export const finishes = {Gloss:[.21,.2], Metallic:[.29,.67], Satin:[.52,.25], Matte:[.82,.05]};
export type TrialStyle = {color:string;finish:keyof typeof finishes};

// Explicit shell materials for exports whose original names were stripped.
// Preserve the maps on printed bodywork, including race numbers and sponsors.
const shells:Record<string,RegExp>={
  "stage-coast-86-v1":/^Body$/,
  "stage-coast-86-v2":/^Body$/,
  "review-supra-jza80-bomex":/1994(PaintA|TexturedA)_Material1$/,
  "review-kawasaki-ninja-cyberpunk":/^100[23]$/,
  "review-kawasaki-ninja-zx-6r":/^Panels$/,
  "review-wrx-sti-spec-c":/^mat_1$/,
  "review-sierra-2500-hd-double-cab":/^Material\.001$/,
  "review-corvette-stingray-harlows":/^(Main_Decal|Second_Decal|wing_paint)$/,
  "review-model-3-standard-source":/^(?:Vertex finish)?$/,
  "review-tacoma-baja":/^color_6383466$/,
  "review-tacoma-trd-pro-2024":/^Deep Ocean Blue/,
};
const body=/pa+int|mm_ext|body color|carrosserie|^primary|smallspecmap_primary|MI_1163010001/i;

export function applyTrialPaint(root:Object3D,id:string,style:TrialStyle) {
  const copies=new Map<MeshStandardMaterial,MeshStandardMaterial>();
  const original=new Map<Mesh,MeshStandardMaterial>();
  const match=shells[id]??body;
  root.traverse(mesh=>{
    if (!(mesh instanceof Mesh)) return;
    const source=mesh.material;
    if (!(source instanceof MeshStandardMaterial) || !match.test(source.name)) return;
    let coat=copies.get(source);
    if (!coat) {
      coat=source.clone();
      coat.onBeforeCompile=source.onBeforeCompile;
      coat.customProgramCacheKey=source.customProgramCacheKey;
      // This export bakes a constant factory blue into all nine body parts.
      // Suppress that multiplier only on the temporary, custom-painted copy.
      if (id==="review-model-3-standard-source") coat.vertexColors=false;
      coat.color.set(style.color);
      [coat.roughness,coat.metalness]=finishes[style.finish];
      coat.metalnessMap=null;
      coat.roughnessMap=null;
      copies.set(source,coat);
    }
    original.set(mesh,source);
    mesh.material=coat;
  });
  return ()=>{
    original.forEach((material,mesh)=>{mesh.material=material;});
    copies.forEach(material=>material.dispose());
  };
}
