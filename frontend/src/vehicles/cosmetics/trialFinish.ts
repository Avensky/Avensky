import { Color, Matrix4 } from "three";
import { applyPaintFinish } from "../../game/preview/garageVehiclePaint.ts";
import { liveries, trialGloss } from "./avenskyFinishes.ts";
import { Mesh, MeshStandardMaterial, type Object3D } from "three";

export const finishes = {Gloss:[.21,.2], Metallic:[.29,.67], Satin:[.52,.25], Matte:[.82,.05]};
export type TrialStyle = {color:string;finish:keyof typeof finishes;design?:string};

// Explicit shell materials for exports whose original names were stripped.
// Preserve the maps on printed bodywork, including race numbers and sponsors.
const shells:Record<string,RegExp>={
  "review-supra-jza80-bomex":/1994(PaintA|TexturedA)_Material1$/,
  "review-kawasaki-ninja-cyberpunk":/^100[23]$/,
  "review-kawasaki-ninja-zx-6r":/^Panels$/,
  "review-sierra-2500-hd-double-cab":/^Material\.001$/,
  "review-corvette-stingray-harlows":/^(Main_Decal|Second_Decal|wing_paint)$/,
  "review-model-3-standard-source":/^(?:Vertex finish)?$/,
  "review-tacoma-baja":/^color_6383466$/,
  "review-tacoma-trd-pro-2024":/^Deep Ocean Blue/,
};
const body=/pa+int|mm_ext|body color|carrosserie|^primary|smallspecmap_primary|MI_1163010001/i;

// Project the accent in the car's rest frame. The bands remain aligned across
// separate body panels without depending on donor UV coordinates or new maps.
function accent(coat:MeshStandardMaterial, local:Matrix4, look:typeof liveries[number]) {
  const key=coat.customProgramCacheKey(), prior=coat.onBeforeCompile;
  const pattern={
    heritage:"abs(abs(p.x) - 0.185) - 0.013",
    center:"abs(abs(p.x) - 0.078) - 0.059",
    rally:"min(abs(p.x + 0.19) - 0.068, abs(p.x + 0.075) - 0.012)",
    stinger:"abs(abs(p.x) - 0.055 - 0.085 * abs(p.z)) - 0.014",
  }[look.art];
  coat.customProgramCacheKey=()=>key+"-avensky-band-"+look.art;
  coat.onBeforeCompile=function(shader,renderer){
    prior.call(this,shader,renderer);
    shader.uniforms.avenPanelFrame={value:local};
    shader.uniforms.avenStripe={value:new Color(look.accent)};
    shader.vertexShader="uniform mat4 avenPanelFrame; varying vec3 avenCarPoint;\n"+shader.vertexShader.replace("#include <begin_vertex>",
      "#include <begin_vertex>\navenCarPoint = (avenPanelFrame * vec4(transformed,1.)).xyz;");
    shader.fragmentShader="uniform vec3 avenStripe; varying vec3 avenCarPoint;\n"+shader.fragmentShader.replace("#include <color_fragment>",`
      #include <color_fragment>
      {
        vec3 p=avenCarPoint;
        float d=${pattern};
        float aa=max(fwidth(d),0.0001);
        diffuseColor.rgb=mix(diffuseColor.rgb,avenStripe,1.-smoothstep(-aa,aa,d));
      }
    `);
  };
}

export function applyTrialPaint(root:Object3D,id:string,style:TrialStyle) {
  const copies=new Map<MeshStandardMaterial,Map<string,MeshStandardMaterial>>();
  const original=new Map<Mesh,Mesh["material"]>();
  const match=shells[id]??body;
  const design=liveries.find(p=>p.name===style.design && p.body===style.color && trialGloss[p.finish]===style.finish);
  if(design) root.updateWorldMatrix(true,true);
  const inverse=design ? (root.parent?.matrixWorld.clone()??new Matrix4()).invert() : undefined;
  root.traverse(mesh=>{
    if (!(mesh instanceof Mesh)) return;
    const restore=mesh.material;
    const adapt=(source:MeshStandardMaterial)=>{
      if (!(source instanceof MeshStandardMaterial) || !source.visible || !match.test(source.name) ||
        /glass|lens|tyre|tire|brake|emblem|badge|window|carbon.?decal|(?:^|[^a-z])rims?(?:$|[^a-z])|reflector|sticker/i.test(source.name))return source;
      const frame=inverse?.clone().multiply(mesh.matrixWorld);
      const key=frame?.elements.join(",")??"plain";
      const variants=copies.get(source)??new Map<string,MeshStandardMaterial>();
      const found=variants.get(key);
      if(found)return found;
      const coat=source.clone();
      coat.onBeforeCompile=source.onBeforeCompile;
      coat.customProgramCacheKey=source.customProgramCacheKey;
      if (id==="review-model-3-standard-source") coat.vertexColors=false;
      coat.color.set(style.color);
      if(design && frame){
        applyPaintFinish(coat,.45,design.finish,design.metallic);
        if(!coat.transparent && !coat.alphaTest && !coat.alphaMap)accent(coat,frame,design);
      } else [coat.roughness,coat.metalness]=finishes[style.finish];
      coat.metalnessMap=null;
      coat.roughnessMap=null;
      variants.set(key,coat);
      copies.set(source,variants);
      return coat;
    };
    const next=Array.isArray(restore)?restore.map(adapt):adapt(restore);
    if(Array.isArray(restore) && Array.isArray(next) ? restore.some((m,i)=>m!==next[i]) : next!==restore) {
      original.set(mesh,restore);mesh.material=next;
    }
  });
  return ()=>{
    original.forEach((material,mesh)=>{mesh.material=material;});
    copies.forEach(variants=>variants.forEach(material=>material.dispose()));
    original.clear();copies.clear();
  };
}
