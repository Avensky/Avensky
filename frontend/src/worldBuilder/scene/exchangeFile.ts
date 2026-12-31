import { create } from "zustand";

type LocalBlock={file:File;edition:string};
export const useExchangeBlock=create<{model:LocalBlock|null;walls:boolean}>(()=>({model:null,walls:true}));

// Only the two measured, self-contained exports match this site's collision
// envelope. Files stay in this browser tab. Never put bytes in a world save.
const editions=new Map([
  [68040508,["Drive","d17fd65e63027baae8d66c1f4c765937cc72bcdd13e2e3ba6f5f5f5ec2a370ea"]],
  [89483924,["Studio","93feb72731932edd57f6c77e813a210ff2ce92dc078c3eeaac23b9f69033f9aa"]],
]);
export async function exchangeFile(file:File) {
  const edition=editions.get(file.size);
  if(!edition) throw Error("Choose the prepared Exchange Drive or Studio GLB.");
  const hash=await crypto.subtle.digest("SHA-256",await file.arrayBuffer());
  const actual=Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,"0")).join("");
  if(actual!==edition[1]) throw Error("This file does not match the measured block.");
  return {file,edition:edition[0]};
}
