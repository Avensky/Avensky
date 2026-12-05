import { create } from "zustand";
import { localArt } from "../state/localArt.ts";

// Stored GLBs in the reviewed archive. Verify each range before allowing
// GLTFLoader to see it, including a restored copy from browser storage.
const ranges={
  "Airliner": [
    42,
    1905508,
    "7879df691d2288595d30cabe6e56449d31c0859ee3831d5d326d4faf8de82011"
  ],
  "Yacht": [
    1905589,
    2273828,
    "d2ab30e5a301a5bd56810809b3077215b14f9de7bf1f70cd6e9ae413e1202aaf"
  ],
  "Garage": [
    4179457,
    3765936,
    "9c354972649e6648b1f7c0f813e3317416797a35715a99a6f26f0b9fc3a903a5"
  ],
  "Bore": [
    7945431,
    12211560,
    "a826bb6527d04fb6e617bbcec4a2e2e716f524b9536090fea4f2e74c40883170"
  ],
  "Bridge": [
    20157031,
    1991136,
    "fa1c4e4e34c0c8ae6be0b5dcdb89bcdb5230321f14d836489fd432c20894d92e"
  ],
  "Asphalt": [
    22148208,
    2518324,
    "5199367fba085f45da10561cd0290ac14aae05abced4f092da39eca4e1bfe3c5"
  ],
  "wb-bridgeset-bridge03": [
    24666587,
    7200404,
    "1a25192cf336e0ec265fbab49dd9ee1e6f06aa87eed3dccedd924ddbbd8454c3"
  ],
  "wb-bridgeset-roadtunnelentrance": [
    31867056,
    378876,
    "f904c54f1c92ffb375f02c62e116579e09fe5fd4702248d1e2afb1a43627b462"
  ],
  "wb-bridgeset-roadtunnel-30m": [
    32245993,
    205912,
    "1e7379c8386c02762a3e8da6f1712b06ac84a7fb357f8265297bdffb38f51b95"
  ],
  "wb-bridgeset-roadtunnel-15m-tunnelexit": [
    32451977,
    191112,
    "7bf9d77e0a463eaf3c991cfd2c45f27567acc0a11aa0ee0d154d1bfab098daf2"
  ],
  "wb-bridgeset-underpath03": [
    32643147,
    687008,
    "b952bb44dcf36fb861d26f1cf4a20455c2023eb79e25dbf18a678cc2eeba589c"
  ],
  "wb-parking-pillar-pt01": [
    33330211,
    4476,
    "c8c157df23413a4314591889d00aa77fcf8c6a2a333d735ef577d627281220c3"
  ]
} as const;
export type Family=keyof typeof ranges;
export type TransitFiles=Record<Family,Blob>;
const key="transit-geometry-v1";
const bytes=33336144;
const hex=(a:ArrayBuffer)=>Array.from(new Uint8Array(a),n=>n.toString(16).padStart(2,"0")).join("");
export async function verifiedTransit(family:Family,blob:Blob){
  const [,size,sha]=ranges[family];
  if(blob.size!==size)throw Error("Incomplete "+family+" geometry.");
  const data=await blob.arrayBuffer();
  if(hex(await crypto.subtle.digest("SHA-256",data))!==sha)throw Error(family+" geometry does not match the pack.");
  return data;
}
export async function unpackTransit(file:Blob){
  if(file.size!==bytes)throw Error("Choose the original Avensky-Transit.zip.");
  const files={} as TransitFiles;
  for(const family of Object.keys(ranges) as Family[]){
    const [start,size]=ranges[family];
    const blob=file.slice(start,start+size);
    await verifiedTransit(family,blob);
    files[family]=blob;
  }
  return files;
}
export const useTransit=create<{files?:TransitFiles;busy:boolean;message:string}>(()=>({busy:false,message:""}));
let started=false;
export async function installTransit(file?:File|null){
  if((file===undefined && started) || useTransit.getState().busy)return;
  started=true;
  useTransit.setState({busy:true,message:""});
  try{
    if(file===undefined){
      useTransit.setState({files:await localArt<TransitFiles>(key)});
    }else{
      const files=file?await unpackTransit(file):undefined;
      await localArt(key,files??null);
      useTransit.setState({files});
    }
  }catch(e){
    useTransit.setState({message:e instanceof Error?e.message:"Allow browser storage to keep the pack."});
  }finally{useTransit.setState({busy:false});}
}
