// Scenery only. The installed Blue Line bridge supplies the river crossing
// and its terminal piers. These approaches stop at its exact two end planes.
const north = [
  [375,421,-.35],[540,363,-.34],[634,340,-.09],[698,334,-.16],
  [738,326.3,.035],[785,344.8,.226],[811,345.95,.165],[840,358,17/77],
];
const south = [
  [1070,419,19/60],[1120,435,.337],[1170,458,.65],[1240,511,.67],[1305,551,.58],
];
const railhead=2+6*(215/220)**2*(3-2*215/220);

// Hermite stations [z, value, derivative]. Use the same derivative at a
// shared edge so rails retain their gauge through the two reverse curves.
function curve(z,knots) {
  const i=Math.max(1,knots.findIndex(k=>k[0]>=z));
  const [z0,v0,s0]=knots[i-1],[z1,v1,s1]=knots[i],dz=z1-z0;
  const t=(z-z0)/dz;
  const v=v0+(v1-v0)*t*t*(3-2*t)+dz*t*(1-t)*((1-t)*s0-t*s1);
  const slope=6*(v1-v0)*t*(1-t)/dz+(1-t)*(1-3*t)*s0+t*(3*t-2)*s1;
  const second=6*(v1-v0)*(1-2*t)/dz**2+((6*t-4)*s0+(6*t-2)*s1)/dz;
  return [v,slope,second];
}

// Under the upper I-5S flyover, then over the lower I-5N ramp. Measure
// rise along the horizontal curve and ease into the existing bridge.
function grades() {
  const rows=[[840,railhead,.000832]];
  let length=0,prev=358;
  for(let z=839;z>=742;z--){
    const [x,slope]=curve(z,north);
    length+=Math.hypot(1,x-prev);
    prev=x;
    if(z===836||z%4===0||z===742)
      rows.unshift([z,railhead+.0598*(length-2),-.0598*Math.hypot(1,slope)]);
  }
  const crest=rows[0][1]+.66;
  return [[375,.98,0],[405,.98,0],[452,2.28,.054],[693,crest-.78,.047],[720,crest,0],...rows];
}
const northGrade=grades(),southGrade=[[1070,8,0],[1240,2.8,-.025],[1305,1.64,0]];

function station(z,plan) {
  const [x,slope]=curve(z,plan),yaw=Math.atan(slope);
  const y=curve(z,plan===north?northGrade:southGrade)[0];
  const c=Math.cos(yaw),s=Math.sin(yaw);
  return {x,y,z,yaw,at:(u,h,v=0)=>[x+c*u+s*v,y+h,z-s*u+c*v]};
}

// Expose the exact installed scenery approach pose to a held regional
// fit. No visual piece or existing river viaduct is changed by this query.
export function sweetwaterRailApproachPort(side,z){
  const plan=side==='north'?north:side==='south'?south:null;
  if(!plan||z<plan[0][0]||z>plan.at(-1)[0])throw Error('Invalid rail approach station');
  const [x,dx,ddx]=curve(z,plan),[y,dy]=curve(z,plan===north?northGrade:southGrade);
  const d=Math.hypot(1,dx);
  return {point:[x,y,z],tangent:[dx/d,1/d],curvature:-ddx/d**3,grade:dy/d};
}

export function sweetwaterRails(){
  const pieces=[];
  for(const plan of [north,south]){
    const isNorth=plan===north,group=isNorth?'tracks-north':'tracks-south';
    const first=plan[0][0],last=plan.at(-1)[0],sample=z=>station(z,plan);
    const box=(p,x,y,w,h,d,color,detail=0,v=0)=>pieces.push({
      group,shape:'box',position:p.at(x,y,v),size:[w,h,d],color,detail,yaw:p.yaw,
    });
    const panel=(a,b,c,d,color,detail=0,part)=>{
      for(const points of [[a,b,c],[a,c,d]])pieces.push({group,shape:'triangle',points,color,detail,...(part?{part}:{})});
    };
    const span=(a,b,u,v,w,h,color,detail=0,part)=>
      panel(a.at(u,v),b.at(u,v),b.at(w,h),a.at(w,h),color,detail,part);
    const poles=isNorth?[380,410,440,470,500,530,560,590,620,650,680,706,728,746,764,782,801,817,836]
      :[1074,1102,1130,1158,1186,1214,1242,1270,1300];
    const bents=isNorth?[486,518,550,582,617,652,683,707,770,789,827]
      :[1100,1130,1160,1190,1220,1250];
    const steps=[first];
    while(steps.at(-1)<last){
      const z=steps.at(-1),end=isNorth?Math.min(last,z<690?690:840):last;
      steps.push(Math.min(end,z+(isNorth&&z>=690?2:6)));
    }
    steps.push(...poles.filter(z=>!steps.includes(z)));
    steps.sort((a,b)=>a-b);
    let ties=0;
    for(let i=1;i<steps.length;i++){
      const a=sample(steps[i-1]),b=sample(steps[i]);
      const length=Math.hypot(b.x-a.x,b.z-a.z);
      const bed=p=>isNorth?p.z<475:p.z>1251;
      const depth=p=>bed(p)?p.y+1:1.113-.27*Math.max(0,Math.min(1,(p.z-680)/30,(795-p.z)/27));
      // Tapered edge girders and the underside are pitched with the deck.
      const da=depth(a),db=depth(b);
      span(a,b,-4.45,-.064,4.45,-.064,'#9a968c',0,'deck');
      span(a,b,-3.96,-.028,3.96,-.028,'#746f65');
      panel(a.at(4,-da),b.at(4,-db),b.at(-4,-db),a.at(-4,-da),'#716f67',0,'underside');
      for(const side of [-1,1]){
        panel(a.at(side*4.45,-.064),b.at(side*4.45,-.064),b.at(side*4,-db),a.at(side*4,-da),
          bed(a)&&bed(b)?'#998c73':'#a6a399');
        span(a,b,side*4.45,-.064,side*4.45,.19,'#a6a296');
        span(a,b,side*4.45,.19,side*4.13,.19,'#c3beb0');
        span(a,b,side*4.13,.19,side*4.13,-.064,'#918d81',1);
        const center=side*2;
        for(const edge of [-.7175,.7175]){
          const u=center+edge;
          span(a,b,u-.049,0,u+.049,0,'#bec1be',0,'rail');
          span(a,b,u-.049,-.027,u-.049,0,'#625949',1);
          span(a,b,u+.049,0,u+.049,-.027,'#625949',1);
        }
        if(a.z>=poles[0]&&b.z<=poles.at(-1)){
          span(a,b,center,5.02,center,5.055,'#434640',1);
          span(a,b,center,5.69,center,5.718,'#54554e',2);
        }
      }
      // Keep sleeper spacing independent of curve tessellation.
      while(ties<length){
        const p=sample(a.z+(b.z-a.z)*ties/length);
        if(p.z>first+.15&&p.z<last-.15)
          for(const side of [-2,2])box(p,side,-.026,2.55,.025,.22,'#60574b',1);
        ties+=1.32;
      }
      ties-=length;
    }
    for(const z of poles){
      const p=sample(z);
      box(p,0,2.97,.15,6.02,.16,'#626861');
      box(p,0,5.79,4.9,.13,.13,'#818781');
      box(p,0,.18,.5,.42,.58,'#aba899',1);
      for(const x of [-2,2]){
        box(p,x,5.39,.063,.71,.065,'#4c544e',1);
        box(p,x,5.54,.135,.18,.135,'#695d51',2);
      }
    }
    for(const z of bents){
      const p=sample(z);
      box(p,0,-1.35,6.4,.64,1.46,'#a7a599');
      const base=-1.5-p.y;
      box(p,0,(base-1.58)/2,2.12,-1.58-base,1.38,'#aaa698');
    }
    // Close the embankment ends at grade and identify the end of each
    // scenery section with paired buffer stops.
    const end=sample(isNorth?first:last);
    panel(end.at(-4.45,-.064),end.at(4.45,-.064),end.at(4,-end.y-1),end.at(-4,-end.y-1),'#91856e');
    const p=sample(isNorth?first+1:last-1);
    for(const x of [-2,2]){
      box(p,x,.56,2.02,.25,.28,'#a95a42',1);
      for(const u of [-.7175,.7175])box(p,x+u,.24,.16,.56,.52,'#594f46',1);
    }
  }
  return pieces;
}
