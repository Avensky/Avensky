import {assetAvailable,assetUrl,stagingAssetsEnabled} from '../../assets/runtimeAssets.ts';
import {createRecordedSirenBank,type RecordedSirenBank} from './recordedSiren.ts';
const banks=new WeakMap<BaseAudioContext,RecordedSirenBank>();
/** The caller obtains this from its shared audio context and explicitly prepares
 * it before mounting the siren. Never fetch absent or unregistered assets. */
export function stagingRecordedSirenBank(context:BaseAudioContext){
  let bank=banks.get(context);
  if(!bank){
    bank=createRecordedSirenBank(context,async spec=>{
      if(!stagingAssetsEnabled||!assetAvailable(spec.path))return null;
      const response=await fetch(assetUrl(spec.path),{credentials:'same-origin',redirect:'error'});
      if(!response.ok)return null;
      const size=response.headers.get('content-length');
      if(size!==null&&Number(size)!==spec.bytes)return null;
      if(!response.body)return null;
      const reader=response.body.getReader(), data=new Uint8Array(spec.bytes);
      let offset=0;
      try{
        for(;;){
          const {done,value}=await reader.read();
          if(done)break;
          if(offset+value.length>data.length){await reader.cancel();return null;}
          data.set(value,offset);offset+=value.length;
        }
        return offset===data.length?data.buffer:null;
      }finally{reader.releaseLock();}
    });
    banks.set(context,bank);
  }
  return bank;
}
