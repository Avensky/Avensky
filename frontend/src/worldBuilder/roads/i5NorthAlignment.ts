// Fit the shared I-5 bend through the 2025 county edge stations in
// palmGridTrace. The installed Palm exit owns the northern tangent. The
// south end meets the skew section under Coronado without a heading jump.
// Controls are [southing, easting, dx/dz], in the regional metre frame.
const controls = [
  [14884,7140.9,.312],
  [14950,7162.95,.424],
  [15010,7191.6,.522],
  [15090,7236.55,.606],
  [15154,7279.65,.722],
  [15230,7338.55,.843],
  [15285,7553.04+.87*(15285-15475.615),.87],
];
export function i5NorthX(z:number) {
  if (z<controls[0][0] || z>controls.at(-1)![0]) throw RangeError("Outside the surveyed I-5 bend");
  const i=controls.findIndex(([s])=>s>=z);
  if(i===0)return controls[0][1];
  const [a,x,m]=controls[i-1], [b,y,n]=controls[i];
  const t=(z-a)/(b-a),u=1-t;
  return x+(y-x)*t*t*(1+2*u)+(b-a)*t*u*(m*u-n*t);
}
