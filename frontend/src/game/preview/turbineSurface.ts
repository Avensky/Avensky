// Two tread samples per tire, two boots and a short trail behind them.
export const pressureCapacity = 12;
export const finCount = 32;
export const finsPerWave = finCount / 4;

// Screen-space filtered bevels on a brushed metal skin. Derivatives are
// measured before taking the tiled remainder to avoid broken edge highlights.
export const turbineSurface = /* glsl */ `
varying vec2 deckPoint;
uniform float deckRadius, pitch, charge, bladeAngle, brilliance;
uniform float flow, launch, breath, flash, finTravel;
uniform vec3 rimBase, markerColor;
uniform vec3 spectrumLow, spectrumHigh;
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
  vec3 aura = mix(spectrumLow, spectrumHigh, .5+.5*dot(d,vec2(.921,-.389)));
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
    // A soft wave travels out along the seams underneath the much
    // brighter live pressure marks. It never changes contact ownership.
    float ring = .5+.5*cos(13.*length(centre)/deckRadius-3.*flow);
    float surge = (.08*charge + .46*launch)*ring*ring*ring;
    vec3 contact = mix(rimBase, aura, .18 + .22*launch);
    light = brilliance * (force*force*contact*(4.3*rim+.82*spill) + aura*surge*(rim+.35*spill));
    return;
  }
  float a = atan(p.y,p.x);
  float t = clamp((r-.849)/.113,0.,1.);
  float phase = a-bladeAngle;
  // Pools fold into one another across the width of the glass. Integer
  // harmonics keep both the angular seam and the wrapped time continuous.
  float bend = .84*sin(2.*a-flow+1.7*t);
  float pool = .5 + .30*cos(3.*a+flow+bend) + .20*sin(5.*a-2.*flow-2.4*t);
  float wave = .5+.5*cos(2.*phase+1.85*t);
  float head = pow(wave, 7.);
  vec3 power = mix(spectrumLow,spectrumHigh,smoothstep(.10,.90,pool));
  power = mix(power, rimBase, .18*charge*(1.-wave));
  vec3 core = mix(power,vec3(1.),.29+.13*launch);
  // Two bright, curved fronts with a long tail. Only these moving tips
  // catch the strobe. The dark gaps and stationary machined edge remain.
  float arc = head*(.65*charge + 1.65*launch + flash*(1.65+1.4*launch));
  float energy = .68 + .34*breath + .62*charge + .7*launch;
  if (r>.849 && r<.962) {
    // Curved, overlapping louvers beneath a stationary glass band.
    // Index the curved vanes in rotor space. A whole fin samples one
    // point in the chase, including where atan wraps from pi to -pi.
    float vane = phase * ${(finCount / (2 * Math.PI)).toFixed(9)} + .48*t + .23*t*t;
    float blade = fract(vane);
    float lag = mod(finTravel - floor(vane) + 1., ${finsPerWave}.0);
    float tip = smoothstep(0.,1.,lag) * (1.-smoothstep(1.,2.5,lag));
    float trail = smoothstep(0.,1.,lag) * (1.-smoothstep(1.,6.5,lag));
    vec3 fin = mix(spectrumLow, spectrumHigh, trail);
    fin = mix(fin, power, .22);
    fin = mix(fin, vec3(1.), tip*(.07+.03*launch));
    // Keep the dark trailing edges readable even at launch.
    float blur = .10*charge*charge+.22*launch;
    float crest = pow(1.-blade,3.);
    float bevel = 1.-smoothstep(.0,.036+radial*10.,blade);
    float depth = smoothstep(0.,.22,t)*(1.-smoothstep(.77,1.,t));
    float strut = smoothstep(.014,.024+radial,abs(fract((a+.08)*.95492966)-.5));
    float glass = pow(max(0.,1.-abs(t-.78)*3.),3.);
    paint = vec3(.06,.077,.09)*(.36+1.6*mix(blade,.5,blur)+sheen+.5*glass);
    float vanes = mix(.14+1.72*crest+.54*bevel, .61, blur);
    float filament = 1.-smoothstep(.012,.057+radial*5.,abs(t-.32-.13*wave));
    float chase = .16 + .72*trail + tip*(.85+.32*charge);
    paint *= .55 + .45*trail;
    light = fin*chase*vanes*energy*(.22+.78*depth);
    light += core*(arc*(.12+.38*depth)*(.28+.72*trail)+filament*(arc+.27*charge+.44*launch));
    light *= strut * brilliance;
    light += vec3(.045,.061,.068)*glass + vec3(.074,.057,.036)*(1.-strut);
  } else {
    float stripe = abs(r-.981);
    float mark = 1.-smoothstep(.047,.064+radial*3.,abs(fract(a*2.54647909)-.5));
    float tracer = 1.-smoothstep(.001,.003+radial,abs(r-.968));
    float trim = 1.-smoothstep(.001,.002+radial,min(abs(r-.845),abs(r-.993)));
    paint = vec3(.095,.077,.06)*(.54+sheen+2.5*trim);
    light = (markerColor*energy*mark*(1.-smoothstep(.003,.008+radial,stripe))
      + mix(rimBase,power,.36)*tracer*(.52+charge*(.64+wave)+launch*(1.+1.5*wave))
      + core*(tracer+trim*.32)*arc)*brilliance;
  }
}
`;
