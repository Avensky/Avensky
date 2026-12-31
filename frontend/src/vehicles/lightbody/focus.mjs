import {DataTexture,LinearFilter,MathUtils,HalfFloatType,DataUtils} from 'three'
// Use the two existing projectors. Move the hot spot off the pavement by
// the bumper and toward the target, with some fill on the right shoulder.
// UVs are the light camera's clip coordinates remapped to the unit square.
const shape=(x,y)=>Math.exp(-x*x-y*y)
export function distribution(x,y,high){
 const shoulder=MathUtils.smoothstep(x,-.08,.36)
 const cut=1-MathUtils.smoothstep(y,.015+.035*shoulder,.078+.051*shoulder)
 const near=shape(x/.70,(y+.134)/.195)*.415
 const low=.014+cut*(near+shape((x-.05)/.54,(y+.015)/.088)*1.93)
 const far=.018+near+shape(x/.33,(y+.034)/.081)*5.05
 return high?far:low
}
function pattern(high){
 const n=128,data=new Uint16Array(n*n*4)
 for(let j=0;j<n;j++)for(let i=0;i<n;i++){
   const k=4*(j*n+i)
   const v=high==null?1:distribution((i+.5)/64-1,(j+.5)/64-1,high)
   data[k]=data[k+1]=data[k+2]=DataUtils.toHalfFloat(v);data[k+3]=DataUtils.toHalfFloat(1)
 }
 const t=new DataTexture(data,n,n);t.type=HalfFloatType;t.minFilter=t.magFilter=LinearFilter;t.needsUpdate=true
 return t
}
export function bindFocus(lamps){
 const slots=lamps.map(l=>[l,l.map,l.color.clone()])
 const plain=pattern(null),low=pattern(false),high=pattern(true)
 return {apply(upgraded,isHigh){
   for(const [l,,color] of slots){
     l.map=upgraded?(isHigh?high:low):plain
     l.color.copy(color)

   }
 },dispose(){
   for(const [l,map,color] of slots){l.map=map;l.color.copy(color)}
   for(const t of [plain,low,high])t.dispose()
 }}
}
