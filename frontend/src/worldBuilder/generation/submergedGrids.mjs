// Breakpoints inserted for a tunnel or quay extend across its entire tile.
// Reuse each original vertex, transform and streaming frame. Collapse only
// submerged intervals where every row has the same linear cross-slope.
// Both diagonals of every old cell then lie on the new planar strip.
const transpose=rows=>rows[0].map((_,i)=>rows.map(row=>row[i]));

function planar(tile,band,axis,left,right) {
  const a=band[0][left], b=band[0][right], span=b[axis]-a[axis];
  if(span<=0)return false;
  const gradient=(b[1]-a[1])/span;
  for(const row of band) {
    const p=row[left];
    for(let i=left;i<=right;i++) {
      const q=row[i];
      if(q[2-axis]!==p[2-axis]||q[axis]!==band[0][i][axis])return false;
      if(i>left && q[axis]<=row[i-1][axis])return false;
      if(tile.position[1]+q[1]*tile.size[1]>=-.02)return false;
      if(Math.abs(q[1]-p[1]-gradient*(q[axis]-a[axis]))*tile.size[1]>.00001)return false;
    }
  }
  return true;
}

function plan(tile,rows,axis,penalty) {
  const choices=[{cost:0}];
  for(let end=1;end<rows.length;end++){
    for(let start=0;start<end;start++){
      const band=rows.slice(start,end+1),keep=[band[0].length-1];
      for(let i=keep[0]-1;i>0;i--)
        if(!planar(tile,band,axis,i-1,keep.at(-1)))keep.push(i);
      keep.push(0);
      const cost=choices[start].cost+penalty+2*(end-start)*(keep.length-1);
      if(!choices[end]||cost<choices[end].cost)choices[end]={cost,start,keep:keep.reverse()};
    }
  }
  const grids=[];
  for(let end=rows.length-1;end;) {
    const {start,keep}=choices[end];
    const strip=rows.slice(start,end+1).map(row=>keep.map(i=>row[i]));
    grids.unshift(axis===0?strip:transpose(strip));
    end=start;
  }
  return {cost:choices.at(-1).cost,grids};
}

// Run once after excavation and all placement sampling. The penalty prices
// one additional streaming owner in triangle units. Retain the first ID.
export function compactSubmergedGrids(objects,penalty=6) {
  const handled=new Set(objects.map(o=>o.id.match(/^(.+)-floor-part-\d+$/)?.[1]).filter(Boolean));
  let saved=0,added=0;
  for(let i=objects.length-1;i>=0;i--){
    const tile=objects[i];
    if(!/^binational-land-\d+-\d+(?:-band-\d+)?$/.test(tile.id)||handled.has(tile.id)||
       tile.yaw||!tile.solid||!tile.terrain||tile.terrain.traffic||tile.terrain.trail)continue;
    const {columns,points}=tile.terrain;
    if(columns===2&&points.length===4)continue;
    const rows=[];
    for(let j=0;j<points.length;j+=columns)rows.push(points.slice(j,j+columns));
    const x=plan(tile,rows,0,penalty),z=plan(tile,transpose(rows),2,penalty);
    const {grids}=x.cost<=z.cost?x:z;
    const gain=2*(rows.length-1)*(columns-1)-grids.reduce((s,g)=>s+2*(g.length-1)*(g[0].length-1),0);
    if(gain<=0)continue;
    const parts=grids.map((grid,k)=>({...tile,id:k?tile.id+'-floor-part-'+k:tile.id,
      terrain:{...tile.terrain,columns:grid[0].length,points:grid.flat()}}));
    objects.splice(i,1,...parts);
    saved+=gain;
    added+=parts.length-1;
    // A fully flat tile can collapse along both axes. Revisit the
    // smaller grid until the strictly positive gain is exhausted.
    if(parts.length===1)i++;
  }
  return {saved,added};
}
