// USGS CA SanDiegoCo D24, 11SMS492604. Separate pavement returns from
// bridge returns. Never sample the bare-earth raster for the upper road.
// Units are metres. The same local vertical origin is used west of Saturn.
const datum=.765;
type Section=number[];

// Shape-preserving tangents for heights, centered tangents for a plan curve.
// Fixed end slopes let the two adjacent surfaces use the same tangent.
function spline(rows:Section[],field:number,start=0,end=0,plan=false) {
  const slope=(i:number)=>(rows[i+1][field]-rows[i][field])/(rows[i+1][0]-rows[i][0]);
  const slopes=rows.map((_,i)=>{
    if(!i)return start;
    if(i===rows.length-1)return end;
    const a=slope(i-1),b=slope(i);
    if(plan)return (a+b)/2;
    return a*b>0?2*a*b/(a+b):0;
  });
  return (distance:number)=>{
    if(distance<=rows[0][0])return rows[0][field];
    if(distance>=rows.at(-1)![0])return rows.at(-1)![field];
    const i=rows.findIndex(r=>r[0]>=distance),a=rows[i-1],b=rows[i];
    const length=b[0]-a[0],t=(distance-a[0])/length,u=1-t;
    return a[field]+(b[field]-a[field])*t*t*(1+2*u)+length*t*u*(slopes[i-1]*u-slopes[i]*t);
  };
}

// Class 17 medians within 1.5 m at Z=15477.49. Shoulder and intersection
// tie-ins outside 7495–7585 are fitted. The game uses a level Outer Rd lip.
export function bridgeGrade(west:number) {
  return spline([[7420,west],[7445,west+.54],[7470,13.48],
    ...[15.42,15.85,16.23,16.54,16.79,16.97,17.07,17.11,17.06,16.97]
      .map((h,i)=>[7495+i*10,h-datum]),
    [7600,15.91],[7615,15.14],[7635,13.78],[7660,11.96],[7670,11.19],[7680,10.75]],1);
}

// Local control stations along the entrance center. X/Z from 2024 NAIP,
// NAVD88 ground medians from the point cloud. Hold the two approach lanes
// through the splitter. Ease the last offset onto the acceleration lane.
export function northEntrance(mouth:number,lip:number,join:Section,dx:number,dz:number,grade:number) {
  const length=203;
  const plan=[
    [0,mouth,lip],[23,mouth,lip+23],[32,7705.1,15521.5],
    [42,7703.9,15531.25],[51,7700.55,15539.7],[61,7695.25,15547.6],
    [70.5,7688.17,15554.24],[80.3,7679.81,15559.19],[90,7670.55,15562.22],
    [99.7,7660.89,15562.69],[109.5,7651.36,15560.64],[119.2,7642.76,15556.23],
    [129,7635.48,15549.78],[139,7628.91,15542.64],[149,7622.64,15535.24],
    [159,7616.39,15527.82],[169,7609.71,15520.7],[181,7601.24,15512.23],
    [193,7592.22,15501.65],[length,join[0],join[2]],
  ];
  const x=spline(plan,1,0,dx,true),z=spline(plan,2,1,dz,true);
  const y=spline([[0,10.75],[15,10.75],
    ...[[21.9,11.2],[31.7,10.87],[41.4,10.53],[51.1,10.395],[60.8,10.19],
      [70.5,10.105],[80.3,10.005],[90,10.12],[99.7,10.24],[109.5,10.30],
      [119.2,10.33],[129,10.39],[139,10.43],[149,10.48],[159,10.47],
      [169,10.47],[177.4,10.43]].map(([s,h])=>[s,h-datum]),
    [length,join[1]]],1,0,grade);
  return {length,section:(u:number)=>{
    if(u<=23)return [mouth,y(u),lip+u,-1,0];
    if(u>=length)return [join[0],join[1],join[2],-dz,dx];
    const vx=x(u+.01)-x(u-.01),vz=z(u+.01)-z(u-.01),speed=Math.hypot(vx,vz);
    return [x(u),y(u),z(u),-vz/speed,vx/speed];
  }};
}
