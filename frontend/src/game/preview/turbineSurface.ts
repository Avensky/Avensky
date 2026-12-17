// Two tread samples per tire, two boots and a short trail behind them.
export const pressureCapacity = 12;

// Screen-space filtered bevels on a brushed metal skin. Derivatives are
// measured before taking the tiled remainder to avoid broken edge highlights.
export const turbineSurface = /* glsl */ `
varying vec2 deckPoint;
uniform float deckRadius, pitch, charge, bladeAngle, brilliance;
uniform float flow, launch;
uniform vec3 rimLow, rimBase, rimHigh;
uniform vec3 pressure[${pressureCapacity}];
float panelNoise(vec2 p) {
  vec3 t = fract(p.xyx * vec3(.1031,.1030,.0973));
  t += dot(t, t.yzx + 33.33);
  return fract((t.x+t.y)*t.z);
}
void deckFinish(inout vec3 paint, inout vec3 light) {
  vec2 p = deckPoint;
  float dist = length(p);
  float r = dist/deckRadius;
  float pixel = max(.0008, .55*length(fwidth(p)));
  float radial = pixel/deckRadius;
  vec2 d = p/max(dist, .001);
  float sheen = pow(abs(dot(d, vec2(.52,.854))), 10.);
  vec3 contact = mix(rimBase, rimHigh, .24 + .45*launch);
  if (r < .837) {
    vec2 period = pitch*vec2(1.,1.73205081);
    vec2 a = mod(p+.5*period,period)-.5*period;
    vec2 b = mod(p,period)-.5*period;
    vec2 v = dot(a,a) <= dot(b,b) ? a : b;
    vec2 centre = p-v;
    vec2 h = abs(v);
    float edge = pitch*.5-max(h.x, dot(h,vec2(.5,.8660254)));
    float seam = 1.-smoothstep(.003-pixel,.005+pixel,edge);
    float lip = 1.-smoothstep(.001,.002+pixel,abs(edge-.007));
    float screws = min(length(h-pitch*vec2(.453,.262)),length(h-pitch*vec2(0.,.524)));
    float hole = 1.-smoothstep(.005-pixel,.008+pixel,screws);
    float grain = (panelNoise(floor(p*vec2(260.,850.)))-.5)*.009;
    float tile = panelNoise(floor(centre*10.+.5));
    paint = vec3(.052,.048,.048)*(.78+.42*tile+.33*sheen)+grain;
    paint *= 1.-.91*max(seam,hole);
    paint += (.06+.09*sheen)*lip + .07*(1.-smoothstep(.001,.002+pixel,abs(screws-.009)));
    float force = 0.;
    for (int i=0; i<${pressureCapacity}; ++i) {
      vec2 diff = abs(centre-pressure[i].xy);
      if (max(diff.x,diff.y)<.01) force=max(force,pressure[i].z);
    }
    float rim = 1.-smoothstep(.006,.012+pixel,edge);
    float spill = exp(-edge*25.);
    light = brilliance * force*force * (contact*(4.3*rim + .82*spill));
    return;
  }
  float a = atan(p.y,p.x);
  float t = clamp((r-.849)/.113,0.,1.);
  float phase = a-bladeAngle;
  // Pools fold into one another across the width of the glass. Integer
  // harmonics keep both the angular seam and the wrapped time continuous.
  float bend = .84*sin(2.*a-flow+1.7*t);
  float pool = .5 + .30*cos(3.*a+flow+bend) + .20*sin(5.*a-2.*flow-2.4*t);
  float wave = .5+.5*cos(phase*3.-bladeAngle*2.);
  vec3 power = mix(rimLow,rimBase,smoothstep(.10,.56,pool));
  power = mix(power,rimHigh,smoothstep(.48,.90,pool+.16*launch));
  power += launch*wave*mix(rimHigh,vec3(1.),.28);
  if (r>.849 && r<.962) {
    // Curved, overlapping louvers beneath a stationary glass band.
    float blade = fract(phase*7.63943727+.48*t+.23*t*t);
    float crest = pow(1.-blade,3.);
    float bevel = 1.-smoothstep(.0,.036+radial*10.,blade);
    float depth = smoothstep(0.,.22,t)*(1.-smoothstep(.77,1.,t));
    float strut = smoothstep(.014,.024+radial,abs(fract((a+.08)*.95492966)-.5));
    float glass = pow(max(0.,1.-abs(t-.78)*3.),3.);
    paint = vec3(.06,.077,.09)*(.36+1.6*blade+sheen+.5*glass);
    light = power*(.17+1.53*crest+.37*bevel) * (.22+.78*depth);
    light *= (.84+charge*(.47+wave*.46)+launch*(.77+wave*.82)) * strut * brilliance;
    light += vec3(.045,.061,.068)*glass + vec3(.074,.057,.036)*(1.-strut);
  } else {
    float stripe = abs(r-.981);
    float mark = 1.-smoothstep(.047,.064+radial*3.,abs(fract(a*2.54647909)-.5));
    float tracer = 1.-smoothstep(.001,.003+radial,abs(r-.968));
    float trim = 1.-smoothstep(.001,.002+radial,min(abs(r-.845),abs(r-.993)));
    paint = vec3(.095,.077,.06)*(.54+sheen+2.5*trim);
    light = (rimBase*.79*mark*(1.-smoothstep(.003,.008+radial,stripe))
      + power*tracer*(.32+charge*(.34+wave)+launch*(1.+1.5*wave)))*brilliance;
  }
}
`;
