import { useId } from "react";
import { hotelDel } from "../../worldBuilder/roads/hotelDel.ts";
import views from "./hotelDelViews.json" with {type:"json"};

// Original vector plates are baked from the same exterior used in Free Drive.
// Each camera is framed on the selected feature, including a view into the court.
export default function HotelDelElevation({featureIndex=0}:{featureIndex?:number}) {
  const index=Number.isInteger(featureIndex) && featureIndex>=0 && featureIndex<views.length?featureIndex:0;
  const {paths,pin}=views[index],title=useId();
  return <svg viewBox="0 0 320 250" role="img" aria-labelledby={title} style={{display:"block",width:"100%",height:"100%"}}>
    <title id={title}>{hotelDel.name} · {hotelDel.features[index].name}</title>
    <rect width="320" height="250" fill="#f2e9d4"/>
    {paths.map(([fill,d])=><path key={fill} d={d} fill={fill} fillRule="evenodd" stroke={fill} strokeLinejoin="round" strokeWidth=".28"/>)}
    <circle cx={pin[0]} cy={pin[1]} r="5.2" fill="none" stroke="#17494f" strokeWidth="2.2"/>
    <circle cx={pin[0]} cy={pin[1]} r="3.1" fill="#ffd482" stroke="#fff7db" strokeWidth="1.3"/>
  </svg>;
}
