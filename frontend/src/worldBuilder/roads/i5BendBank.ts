import survey from "./i5BendBank.json" with {type:"json"};

// Survey coordinates and heights in the same regional metre frame as
// the road bake. Each row starts at an existing soil vertex. Keeping
// that shared vertex avoids a second seam along the paved shoulder.
export function bankRows(rows:number[][]) {
  return rows.map(([x,y,z,nx,nz,...heights],i)=>{
    const reach=Math.min(11,Math.min(i,rows.length-1-i)*2);
    const row=[[x,y,z]];
    const round=(n:number)=>Math.round(n*10000)/10000;
    let last=0;
    for(const [j,d] of [3,7,11].entries()) {
      const distance=Math.min(d,reach), h=row.at(-1)![1];
      if(distance<=last)row.push(row.at(-1)!);
      else row.push([round(x+nx*distance),round(h+(heights[j]-h)*(distance-last)/(d-last)),round(z+nz*distance)]);
      last=distance;
    }
    return row;
  });
}

export function bendBank(soil:number[][][]) {
  const edges=new Set(soil.flat().map(p=>p.join(",")));
  const rows=bankRows(survey);
  const add=(a:number[],b:number[],c:number[])=>{
    if(a===b || b===c || a===c)return;
    const area=(b[2]-a[2])*(c[0]-a[0])-(b[0]-a[0])*(c[2]-a[2]);
    if(!(area>.001))throw Error("Folded I-5 bank");
    soil.push([a,b,c]);
  };
  for(const [i,b] of rows.entries()) {
    if(!edges.has(b[0].join(",")))throw Error("Resurvey the I-5 shoulder at "+b[0]);
    if(!i)continue;
    const a=rows[i-1];
    for(let k=1;k<b.length;k++) {
      add(a[k-1],b[k-1],b[k]);
      add(a[k-1],b[k],a[k]);
    }
  }
}
