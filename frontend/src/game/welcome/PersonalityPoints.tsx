import { useState } from "react";
import { GameButton } from "../../components/GameButton";
import { POINT_POOLS, adjustRank, budget, eligibleRankLines, pointsLeft, type PointBuild, type PointPool } from "../../../../packages/dialogue-catalog/progression.mjs";
import "./personalityPoints.css";

export const POINT_SECTIONS = ["attributes","traits","specialties"] as const;
export function PersonalityPoints({ build, pool, onChange, level=1, busy=false, creator=false }: {
  build:PointBuild;pool:PointPool;onChange:(build:PointBuild)=>void;level?:number;busy?:boolean;creator?:boolean;
}) {
  const config=POINT_POOLS[pool];
  const [focused,setFocused]=useState(config.items[0].id);
  const selected=config.items.find(item=>item.id===focused)??config.items[0];
  const rank=build[pool][selected.id],left=pointsLeft(build,pool,level);
  const allUnlocked=eligibleRankLines(build);
  const unlocked=allUnlocked.filter(line=>line.pool===pool&&line.id===selected.id);
  const next=config.thresholds.find(value=>value>rank);
  function change(id:string,delta:number) {
    setFocused(id);
    const result=adjustRank(build,pool,id,delta,level);
    if(result!==build)onChange(result);
  }
  return <section className="personality-points" aria-label={config.label}>
    <div className="personality-points-summary menu-panel-frame">
      <span><strong>{left}</strong> / {budget(pool,level)} points available</span>
      <small>Level {level} · +{config.perTen} every 10 levels</small>
    </div>
    <div className="personality-point-rows">
      {config.items.map(item=>{
        const value=build[pool][item.id];
        return <div key={item.id} className="personality-point-row" data-active={selected.id===item.id||undefined} data-controller-row data-controller-columns="2">
          <span className="personality-point-name">{item.label}</span>
          <div className="personality-point-marks" aria-hidden="true">
            {Array.from({length:config.cap},(_,i)=><i key={i} data-filled={i<value||undefined}/>)}
          </div>
          <span className="personality-point-number" aria-label={item.label+" "+value+" of "+config.cap}>{value}/{config.cap}</span>
          <GameButton variant="custom" className="personality-point-control chamfered-frame" data-creator-option={creator?"minus-"+item.id:undefined}
            aria-label={"Decrease "+item.label} disabled={busy||value<=config.base} onFocusCapture={()=>setFocused(item.id)}
            onPress={()=>change(item.id,-1)}>−</GameButton>
          <GameButton variant="custom" className="personality-point-control chamfered-frame" data-creator-option={creator?"plus-"+item.id:undefined}
            aria-label={"Increase "+item.label} disabled={busy||left<=0||value>=config.cap} onFocusCapture={()=>setFocused(item.id)}
            onPress={()=>change(item.id,1)}>+</GameButton>
        </div>;
      })}
    </div>
    <div className="personality-unlock menu-panel-frame" aria-label="Dialogue preview">
      <header><strong>{selected.label}</strong><small>{allUnlocked.length} unique lines unlocked</small></header>
      <p>{selected.description}</p>
      {unlocked.length>0 && <p className="personality-unlock-quote">“{unlocked.at(-1)!.text}”</p>}
      {next!==undefined ? <small>Next dialogue unlock · rank {next}</small> : <small>All current dialogue tiers unlocked</small>}
      {next!==undefined && <p className="personality-unlock-locked">“{selected.lines[config.thresholds.indexOf(next)]}”</p>}
    </div>
    <small className="personality-device-note">Dialogue only · saved on this device · training planned</small>
  </section>;
}
