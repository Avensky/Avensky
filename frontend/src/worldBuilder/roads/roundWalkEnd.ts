// A free end is a pair of fillets inside the last sidewalk panel.
// Keep the transverse cut on the original station, including on a skew.
// Rows are [curb X,Y,Z, back X,Y,Z], ordered toward the free end.
export function roundWalkEnd(previous:number[],end:number[]) {
  const width=Math.hypot(end[3]-end[0],end[5]-end[2]);
  const edge=(k:number)=>{
    const dx=end[k]-previous[k],dz=end[k+2]-previous[k+2];
    const length=Math.hypot(dx,dz),ux=dx/length,uz=dz/length;
    const vx=(end[3-k]-end[k])/width,vz=(end[5-k]-end[k+2])/width;
    const cross=ux*vz-uz*vx;
    const angle=Math.atan2(Math.abs(cross),ux*vx+uz*vz);
    return {k,length,ux,uz,cross,angle,reach:Math.tan(angle/2)};
  };
  const a=edge(0),b=edge(3);
  // Leave a flat between the two arcs and a straight before the first
  // tangent. The two corners generally reach tangency at different times.
  const radius=Math.min(.82*width/(a.reach+b.reach),.9*a.length/a.reach,.9*b.length/b.reach);
  if(!(radius>0 && a.cross*b.cross<0))throw Error("Invalid sidewalk terminal panel");
  const trim=radius*Math.max(a.reach/a.length,b.reach/b.length);
  const count=Math.ceil(8*Math.max(a.angle,b.angle));
  const turn=({k,length,ux,uz,cross,angle,reach}:typeof a)=>{
    const tangent=radius*reach, straight=trim*length-tangent;
    const steps=Math.min(count-2,Math.round(count*straight/(straight+radius*angle)));
    return (i:number)=>{
      const t=i<=steps?0:(i-steps)/(count-steps);
      const lead=i<steps?straight*(1-i/steps):0;
      const along=radius*Math.sin(angle*t)-tangent-lead;
      const across=Math.sign(cross)*radius*(1-Math.cos(angle*t));
      // Interpolate in the original skewed panel, so a flat landing
      // remains flat and the two tip vertices meet the terminal grade.
      const lateral=across/cross,depth=lateral*Math.cos(angle)-along;
      const y=end[k+1]+(previous[k+1]-end[k+1])*depth/length
        +(end[4-k]-end[k+1])*lateral/width;
      return [end[k]+ux*along-uz*across,y,end[k+2]+uz*along+ux*across];
    };
  };
  const curb=turn(a),back=turn(b);
  const start=end.map((v,k)=>v+(previous[k]-v)*trim);
  return [start,...Array.from({length:count},(_,i)=>[...curb(i+1),...back(i+1)])];
}
