// World metres. Sections run along the alignment. Each side starts at the
// outer white stripe, including any auxiliary lane in use at that station.
export function freewaySections({rows, crossings=[], shoulder, tolerance=.45}) {
  if (!Number.isFinite(shoulder) || shoulder<=0 || !Number.isFinite(tolerance) ||
      tolerance<0 || rows.length<2) throw Error("Invalid section settings");
  const sides=["left","right"];
  for (const [i,r] of rows.entries()) {
    if (!Number.isFinite(r.s) || (i && r.s<=rows[i-1].s)) throw Error("Invalid station");
    for (const side of sides) {
      const {stripe,ground,run,normal}=r[side];
      if (stripe.length!==3 || normal.length!==2 ||
          ![...stripe,...normal,ground,run].every(Number.isFinite) ||
          Math.abs(Math.hypot(...normal)-1)>.001 || run<=shoulder)
        throw Error("Check lateral survey at "+r.s);
    }
  }
  const cuts=new Set(rows.map(r=>r.s));
  // Split at both thresholds. Averaging a cut and fill across a long
  // interval would otherwise label the whole bank level.
  for(let i=1;i<rows.length;i++) for(const side of sides) {
    const a=rows[i-1],b=rows[i];
    const h=a[side].stripe[1]-a[side].ground,k=b[side].stripe[1]-b[side].ground;
    for(const threshold of [-tolerance,tolerance]) {
      const t=(threshold-h)/(k-h);
      if(t>0 && t<1) cuts.add(a.s+(b.s-a.s)*t);
    }
  }
  const spans=[...crossings].sort((a,b)=>a.from-b.from);
  for (const [i,c] of spans.entries()) {
    if (!c.id || !["over","under"].includes(c.freeway) ||
        ![c.from,c.to,c.soffit,c.lower,c.required].every(Number.isFinite) ||
        c.from>=c.to || c.from<rows[0].s || c.to>rows.at(-1).s ||
        (i && spans[i-1].to>c.from) || c.required<=0 ||
        c.soffit-c.lower<c.required) throw Error("Check crossing "+c.id);
    cuts.add(c.from); cuts.add(c.to);
  }
  function section(s) {
    const j=rows.findIndex(r=>r.s>=s), b=rows[j];
    if (b.s===s) return b;
    const a=rows[j-1], t=(s-a.s)/(b.s-a.s);
    const mix=(x,y)=>x+(y-x)*t;
    const row={s};
    for (const side of sides) {
      const p=a[side],q=b[side];
      const lerp=key=>p[key].map((v,k)=>mix(v,q[key][k]));
      const n=lerp("normal"),l=Math.hypot(...n);
      if(l<.9) throw Error("Densify bend at "+s);
      row[side]={stripe:lerp("stripe"),normal:n.map(v=>v/l),
        ground:mix(p.ground,q.ground),run:mix(p.run,q.run)};
    }
    return row;
  }
  function profile({stripe:[x,y,z],normal:[dx,dz],ground,run}) {
    const at=(d,h)=>[x+d*dx,h,z+d*dz];
    return {line:at(0,y),edge:at(shoulder,y),toe:at(run,ground),rise:y-ground};
  }
  const sorted=[...cuts].sort((a,b)=>a-b).map(section);
  const bands=[];
  for(let i=1;i<sorted.length;i++){
    const a=sorted[i-1],b=sorted[i];
    const crossing=spans.find(c=>a.s>=c.from && b.s<=c.to);
    for(const side of sides) {
      const p=profile(a[side]),q=profile(b[side]),delta=(p.rise+q.rise)/2;
      const kind=crossing?.freeway==="over" ? "bridge" :
        delta>tolerance ? "fill" : delta< -tolerance ? "cut" : "level";
      const band={from:a.s,to:b.s,side,kind,crossing:crossing?.id,
        asphalt:[p.line,q.line,q.edge,p.edge],bank:[],plants:[]};
      if(kind!=="bridge") {
        band.bank=[p.edge,q.edge,q.toe,p.toe];
        // Barycentric point inside the first bank triangle, away from the shoulder.
        if(!crossing && kind!=="level" && Math.min(a[side].run,b[side].run)-shoulder>=8){
          const root=q.toe.map((v,k)=>.65*v+.2*p.edge[k]+.15*q.edge[k]);
          const [x,y,z]=root, flower=kind==="cut";
          band.plants.push({x,y,z,kind:flower?"flower":"tree",yaw:(i%2)*3,
            height:flower?1.2:7,radius:flower ? .8:3});
        }
      }
      bands.push(band);
    }
  }
  return {bands,abutments:spans.filter(c=>c.freeway==="over").flatMap(c=>
    [c.from,c.to].map(s=>({id:c.id,s,edges:sides.map(k=>profile(section(s)[k]).edge)})))};
}
