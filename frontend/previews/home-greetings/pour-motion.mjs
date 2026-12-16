// Local table coordinates. Rotate the complete setting half a turn for Dorian.
const clamp = x => Math.max(0, Math.min(1, x));
const smooth = x => x*x*(3-2*x);
const rise = (t,a,b) => smooth(clamp((t-a)/(b-a)));
const hold = (t,a,b,c,d) => rise(t,a,b)*(1-rise(t,c,d));

function take(title, stop) {
  return {title, solo:true, duration:stop+3.34,
    cues:[[1.23,"Grip"],[2.21,"Lift"],[3.08,"Pour"],[stop+.67,"Level"],
      [stop+1.81,"Set down"],[stop+2.19,"Release"],[stop+3.34,"Rest"]]};
}
export const pourTakes = {tea:take("Pour tea",4.58), milk:take("Add milk",3.58)};
export const spoutTip = [-.09,.084,0];
export const cupSeat = [.047,.797,-.116];

export function reservePour(id, owner, occupied, {jug=true,cup=true,seat=true,fill=0}={}) {
  if (!Object.hasOwn(pourTakes,id) || !jug || !cup || !seat ||
      fill!==(id==="milk" ? .68 : 0) || occupied.has("tea")) return null;
  const ticket={owner,release(){
    if(occupied.get("tea")===ticket)occupied.delete("tea");
  }};
  occupied.set("tea",ticket);
  return ticket;
}

export function pourState(id,time) {
  const {duration}=pourTakes[id], milk=id==="milk", t=Math.max(0,Math.min(time,duration));
  const stop=duration-3.34;
  const reach=hold(t,.1,.98,stop+2.19,stop+3.21);
  const grip=hold(t,.98,1.23,stop+1.91,stop+2.19);
  const lift=hold(t,1.33,2.28,stop+.79,stop+1.81);
  const lean=hold(t,.03,.85,stop+2.19,stop+3.15);
  const tip=hold(t,2.28,3.08,stop,stop+.74);
  const angle=tip*(milk ? .38 : .54);
  const [sx,sy]=spoutTip;
  const dx=sx*Math.cos(angle)-sy*Math.sin(angle);
  const dy=sx*Math.sin(angle)+sy*Math.cos(angle);
  const [cx,base,cz]=cupSeat;
  const x=.192+lift*(cx-dx-.192), y=.855+lift*(milk ? .119 : .149), z=-.142+lift*(cz+.142);
  const progress=rise(t,2.98,stop+.08);
  const fill=milk ? .68+.16*progress : .68*progress;
  const stream=hold(t,2.98,3.06,stop,stop+.08);
  const phase=t<.98?"Reach":t<1.33?"Grip":t<2.28?"Lift":t<2.98?"Tilt":
    stream>0?"Pour":t<stop+.79?"Level":t<stop+1.81?"Set down":t<stop+2.19?"Release":"Return";
  return {t,phase,reach,grip,lift,lean,tip,progress,fill,stream,angle,
    owner:lift>0?"right":"table",jug:[x,y,z,angle],outlet:[x+dx,y+dy,z],surface:base+.005+.08*fill};
}
