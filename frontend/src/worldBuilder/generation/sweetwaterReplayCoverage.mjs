// Candidate replay manifest only: no claim that any route has been driven.
// Cover all source edges, consecutive directed edge pairs (including lane
// changes and tapers), and every reachable source-boundary lane pair.
// The regional installed graph still must bind all external ports.
export function planSweetwaterReplayCoverage(guides){
 const edges=new Map(),out=new Map(),incoming=new Map(),nodes=new Set();
 for(const g of [...guides].sort((a,b)=>a.id.localeCompare(b.id))){
   if(edges.has(g.id))throw Error('Duplicate directed guide '+g.id);
   const length=g.points.slice(1).reduce((sum,p,i)=>sum+Math.hypot(p.point[0]-g.points[i].point[0],p.point[2]-g.points[i].point[2]),0);
   edges.set(g.id,{...g,length});nodes.add(g.from);nodes.add(g.to);
   if(!out.has(g.from))out.set(g.from,[]);out.get(g.from).push(g);
   if(!incoming.has(g.to))incoming.set(g.to,[]);incoming.get(g.to).push(g);
 }
 const roots=[...nodes].filter(n=>!incoming.has(n)).sort(),sinks=[...nodes].filter(n=>!out.has(n)).sort();
 function walk(starts,reverse=false){
   const paths=new Map(starts.map(n=>[n,[]])),queue=[...starts],adj=reverse?incoming:out;
   for(let i=0;i<queue.length;i++){
     const n=queue[i];for(const g of adj.get(n)??[]){
       const target=reverse?g.from:g.to;if(paths.has(target))continue;
       paths.set(target,reverse?[g.id,...paths.get(n)]:[...paths.get(n),g.id]);queue.push(target);
     }
   }
   return paths;
 }
 const prefixes=walk(roots),suffixes=walk(sinks,true),routes=new Map(),required=new Set(),unreachable=[];
 const edgeKey=id=>'edge:'+id,pairKey=(a,b)=>'pair:'+JSON.stringify([a,b]),movementKey=(a,b)=>'movement:'+JSON.stringify([a,b]);
 function add(ids){
   if(!ids?.length)return;
   const first=edges.get(ids[0]),last=edges.get(ids.at(-1));
   if(!roots.includes(first.from)||!sinks.includes(last.to))throw Error('Replay is not boundary-to-boundary');
   for(let i=1;i<ids.length;i++)if(edges.get(ids[i-1]).to!==edges.get(ids[i]).from)throw Error('Replay jumps graph nodes');
   const id=JSON.stringify(ids);if(routes.has(id))return;
   const keys=new Set([movementKey(first.from,last.to),...ids.map(edgeKey),...ids.slice(1).map((b,i)=>pairKey(ids[i],b))]);
   routes.set(id,{root:first.from,sink:last.to,edges:ids,length:ids.reduce((s,g)=>s+edges.get(g).length,0),keys});
 }
 for(const g of edges.values()){
   const key=edgeKey(g.id);required.add(key);
   if(!prefixes.has(g.from)||!suffixes.has(g.to))unreachable.push(key);
   else add([...prefixes.get(g.from),g.id,...suffixes.get(g.to)]);
   for(const next of out.get(g.to)??[]){
     const key=pairKey(g.id,next.id);required.add(key);
     if(!prefixes.has(g.from)||!suffixes.has(next.to)){unreachable.push(key);continue;}
     add([...prefixes.get(g.from),g.id,next.id,...suffixes.get(next.to)]);
   }
 }
 let movements=0;
 for(const root of roots){
   const paths=walk([root]);for(const sink of sinks)if(paths.has(sink)){
     required.add(movementKey(root,sink));movements++;add(paths.get(sink));
   }
 }
 const missing=new Set(required),selected=[];
 while(missing.size){
   let best=null,gain=0;
   for(const r of routes.values()){
     let count=0;for(const k of r.keys)if(missing.has(k))count++;
     if(count>gain||(count===gain&&count>0&&r.length<best.length)){best=r;gain=count;}
   }
   if(!best)break;
   for(const k of best.keys)missing.delete(k);
   selected.push({id:'swr-replay-'+String(selected.length+1).padStart(3,'0'),root:best.root,sink:best.sink,
     guideIds:best.edges,length:best.length,executed:false,newlyCovered:gain});
 }
 const counts={edges:edges.size,transitions:[...required].filter(k=>k.startsWith('pair:')).length,movements};
 return {activation:false,executed:false,roots,sinks,counts,required:required.size,routes:selected,unreachable,missing:[...missing],
   totalLength:selected.reduce((sum,r)=>sum+r.length,0),
   pending:'Bind actual installed external lane ports and exact region payload; replay every listed course at native BRZ steering/speed with wheel/support and graph transition checks. Source coverage is not native playability.'};
}
