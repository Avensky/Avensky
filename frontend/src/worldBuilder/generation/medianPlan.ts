/** All distances in metres. Station increases east, positive lateral is south.
 * One pocket narrows a planted island on the approaching driver's side.
 * Callers split the island at crossings before generating any planting. */
export type MedianPlan = {
  start:number; end:number; half:number; nose:number;
  pocket?:{at:"start"|"end"; width:number; storage:number; taper:number};
};

export function medianSection(plan:MedianPlan,s:number) {
  const {start,end,half,nose,pocket:p}=plan;
  if(![s,start,end,half,nose].every(Number.isFinite) || half<=0 || nose<=0 ||
    end-start<=2*nose || (p && (![p.width,p.storage,p.taper].every(Number.isFinite) ||
      p.taper<=0 || p.storage<nose || p.width<=0 || p.width>2*half-.8 ||
      p.storage+p.taper+nose>end-start))) throw Error("Invalid median or turn pocket");
  if(s<start || s>end) return;
  const d=p?.at==="end"?end-s:s-start;
  const t=p?Math.max(0,Math.min(1,(d-p.storage)/p.taper)):1;
  const open=p?p.width*(1-t*t*(3-2*t)):0;
  const lo=-half+(p?.at==="start"?open:0);
  const hi=half-(p?.at==="end"?open:0);
  const center=(hi+lo)/2;
  const f=Math.min(s-start,end-s,nose)/nose;
  const radius=.24+((hi-lo)/2-.24)*Math.sqrt(f*(2-f));
  return {north:center-radius,south:center+radius,center,open};
}

export function medianPlanting(plan:MedianPlan, setback:number, spacing:number) {
  if(!Number.isFinite(spacing)||!Number.isFinite(setback)||spacing<1||setback<plan.nose)
    throw Error("Invalid planting interval");
  const sites=[];
  for(let s=plan.start+setback;s<=plan.end-setback;s+=spacing){
    const section=medianSection(plan,s)!;
    sites.push({s,z:section.center,width:section.south-section.north});
  }
  return sites;
}
