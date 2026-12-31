// Source-safe pins for separately delivered, private runtime WAV derivatives.
export type SirenTone = 'wail' | 'yelp';
export type RecordedLoop = Readonly<{path:string;sha256:string;bytes:number;samples:number}>;
export const SILVERADO_RECORDED_LOOPS: Readonly<Record<SirenTone,RecordedLoop>> = Object.freeze({
  wail:Object.freeze({path:'/models/emergency-audio/silverado-wail.bin',sha256:'a13db61f43cf3b13c3ca7f41ed9c8afd98a3a7ce0899026783d183fb28f4cd69',bytes:512824,samples:256390}),
  yelp:Object.freeze({path:'/models/emergency-audio/silverado-yelp.bin',sha256:'7a505e087568a393e4648dd4bc3fb658c03957cd2f03dabf3d7d9e5a3a87ff7e',bytes:416614,samples:208285}),
});
const rate=48000;
export async function decodeRecordedLoop(context:BaseAudioContext, data:ArrayBuffer, spec:RecordedLoop):Promise<AudioBuffer>{
  if(!Number.isSafeInteger(spec.samples)||spec.samples<1||spec.samples>rate*30||data.byteLength!==spec.bytes||spec.bytes!==44+2*spec.samples)throw Error('Invalid siren length');
  const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),x=>x.toString(16).padStart(2,'0')).join('');
  if(digest!==spec.sha256)throw Error('Invalid siren digest');
  const v=new DataView(data);
  if(v.getUint32(0)!==0x52494646||v.getUint32(4,true)!==spec.bytes-8||
     v.getUint32(8)!==0x57415645||v.getUint32(12)!==0x666d7420||
     v.getUint32(16,true)!==16||v.getUint16(20,true)!==1||v.getUint16(22,true)!==1||
     v.getUint32(24,true)!==rate||v.getUint32(28,true)!==rate*2||
     v.getUint16(32,true)!==2||v.getUint16(34,true)!==16||
     v.getUint32(36)!==0x64617461||v.getUint32(40,true)!==spec.samples*2)throw Error('Invalid siren PCM header');
  const pcm=new Float32Array(spec.samples);
  for(let i=0;i<pcm.length;i++)pcm[i]=v.getInt16(44+i*2,true)/32768;
  const buffer=context.createBuffer(1,pcm.length,rate);
  buffer.copyToChannel(pcm,0);
  return buffer;
}
export type RecordedSirenBank=ReturnType<typeof createRecordedSirenBank>;
/** Share one bank per host audio context. No network/decoding until prepare;
 * a missing or invalid clip remains null (procedural fallback). */
export function createRecordedSirenBank(context:BaseAudioContext,load:(spec:RecordedLoop)=>Promise<ArrayBuffer|null>,catalog=SILVERADO_RECORDED_LOOPS){
  const buffers=new Map<SirenTone,AudioBuffer>();
  let pending:Promise<void>|undefined;
  return {
    context,
    get(mode:SirenTone){return buffers.get(mode)??null;},
    prepare(){
      return pending??=Promise.all((['wail','yelp'] as const).map(async mode=>{
        try{
          const spec=catalog[mode],bytes=await load(spec);
          if(bytes)buffers.set(mode,await decodeRecordedLoop(context,bytes,spec));
        }catch{/* Invalid, unavailable or unsupported clip: fail back to synthesis. */}
      })).then(()=>{});
    }
  };
}
