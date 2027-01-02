import { fitFleetMarkings } from "../ems/markings.ts";
import { shvanAmbulance, vitoAmbulance } from "../ems/surfaces.ts";
import { centennialPatrolId, coloradoPatrolId, crewPatrolId, f450PatrolId, trxPatrolId, transportId, valleyId } from "./pickupPatrol.ts";
import { model3VisualId } from "../tools/model3Optics.ts";
import { sierraPaint } from "../tools/sierraSurfaces.ts";
import { Mesh, MeshStandardMaterial, type Object3D } from "three";

export const finishes = {Gloss:[.21,.2], Metallic:[.29,.67], Satin:[.52,.25], Matte:[.82,.05]};
export type TrialStyle = {color:string;finish:keyof typeof finishes};

// Explicit shell materials for exports whose original names were stripped.
// Preserve the maps on printed bodywork, including race numbers and sponsors.
const workshopBlue = /^Deep Ocean Blue \| Metallic flake \+ clearcoat$/;
const shells:Record<string,RegExp>={
  [vitoAmbulance]:/^Body$/,
  [shvanAmbulance]:/^body$/,
  "stage-supra-1998":/^wigeon$/,
  "review-gr-supra-lb-silhouette":/2020(?:PaintC|Textured2A)_Material1$/,
  "review-supra-jza80-bomex":/1994(PaintA|TexturedA)_Material1$/,
  "review-kawasaki-ninja-cyberpunk":/^100[23]$/,
  "review-kawasaki-ninja-zx-6r":/^Panels$/,
  "review-wrx-sti-spec-c":/^mat_1$/,
  "review-sierra-2500-hd-double-cab":/^Material\.001$/,
  "review-corvette-stingray-harlows":/^(Main_Decal|Second_Decal|wing_paint)$/,
  "review-model-3-standard-source":/^(?:Vertex finish)?$/,
  "review-tacoma-baja":/^(?:color_6383466|Midnight blue \| TRD metallic)$/,
  "review-tacoma-trd-pro-2024":/^Deep Ocean Blue/,
  "review-lightbody-85":/^Lightbody Paint$/,
  [valleyId]:/^Paint$/,
  "review-s730-2016":/^(carpaint|upperPanel)$/,
  [transportId]:/^Tactical Paint$/,
  [coloradoPatrolId]:/^Street_Paint$/,
  [centennialPatrolId]:/^CEN_Paint$/,
  [crewPatrolId]:/^Street_Paint$/,
  [f450PatrolId]:/^Street_Paint$/,
  [trxPatrolId]:/^TRX_Paint$/,
  "review-tacoma-single-cab":workshopBlue,
  "review-cars3-ford-f-150-raptor":/^Street_Paint$/,
  "review-tacoma-baja-sprint":workshopBlue,
  "review-strand-rescue-08":/^Strand yellow \| Metallic flake \+ clearcoat$/,
};
const body=/pa+int|mm_ext|body color|carrosserie|^primary|smallspecmap_primary|MI_1163010001/i;

export function applyTrialPaint(root:Object3D,id:string,style:TrialStyle) {
  id = model3VisualId(id, root);
  const copies=new Map<MeshStandardMaterial,MeshStandardMaterial>();
  const original=new Map<Mesh,MeshStandardMaterial>();
  const match=shells[id]??body;
  const restoreTrim: Array<() => void> = [];
  root.traverse(mesh=>{
    if (!(mesh instanceof Mesh)) return;
    const source=mesh.material;
    if (!(source instanceof MeshStandardMaterial) || source.userData.mirrorFace || !match.test(source.name)) return;
    // The Silverado shares its AO atlas and material across the body and running gear.
    if (id===centennialPatrolId && !/^CEN_(Body|DoorLeft|DoorRight|CamperPaint|GatePaint)$/.test(mesh.name)) return;
    let coat=copies.get(source);
    if (!coat) {
      coat=source.clone();
      coat.onBeforeCompile=source.onBeforeCompile;
      coat.customProgramCacheKey=source.customProgramCacheKey;
      // Disable only the factory artwork on this copy. Keep the separate
      // hatch wing mask and avoid sharing defines with the factory coat.
      if (id === "stage-supra-1998" || id === "review-civic-ek9-spoon") {
        const custom = coat as MeshStandardMaterial & { defines: Record<string, unknown> };
        custom.defines = { ...custom.defines, [id === "stage-supra-1998" ? "AV_A80_SOLID" : "AV_MARISMA_SOLID"]: 1 };
      }
      // This export bakes a constant factory blue into all nine body parts.
      // Suppress that multiplier only on the temporary, custom-painted copy.
      if (id==="review-model-3-standard-source") coat.vertexColors=false;
      coat.color.set(style.color);
      if (id===vitoAmbulance || id===shvanAmbulance) fitFleetMarkings(coat, id===vitoAmbulance);
      [coat.roughness,coat.metalness]=finishes[style.finish];
      coat.metalnessMap=null;
      coat.roughnessMap=null;
      copies.set(source,coat);
    }
    const release = id === "review-sierra-2500-hd-double-cab" ? sierraPaint(mesh, coat) : undefined;
    if (release) { restoreTrim.push(release); return; }
    original.set(mesh,source);
    mesh.material=coat;
  });
  return ()=>{
    original.forEach((material,mesh)=>{mesh.material=material;});
    for (const release of restoreTrim.splice(0)) release();
    copies.forEach(material=>material.dispose());
  };
}
