// Screen-space filtered bevels on a brushed metal skin. Derivatives are
// measured before taking the tiled remainder to avoid broken edge highlights.
export const turbineSurface = /* glsl */ `
varying vec2 deckPoint;
uniform float deckRadius, pitch, charge, bladeAngle, brilliance;
uniform vec3 pressure[6];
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
  vec3 amber = vec3(1.,.43,.09);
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
    for (int i=0; i<6; ++i) {
      vec2 diff = abs(centre-pressure[i].xy);
      if (max(diff.x,diff.y)<.01) force=max(force,pressure[i].z);
    }
    float rim = 1.-smoothstep(.006,.012+pixel,edge);
    float spill = exp(-edge*25.);
    light = brilliance * force*force * (vec3(3.7,1.95,.6)*rim + amber*.58*spill);
    return;
  }
  float a = atan(p.y,p.x);
  float t = clamp((r-.849)/.113,0.,1.);
  float phase = a-bladeAngle;
  float mask = smoothstep(.04,.56,charge);
  float wave = .5+.5*cos(phase*3.-bladeAngle*2.);
  vec3 power = mix(vec3(.38,.68,.8),vec3(.025,.48,1.),mask);
  power = mix(power,vec3(.61,.09,1.),smoothstep(.49,.83,charge));
  power = mix(power,vec3(1.,.46,.075),smoothstep(.78,.99,charge));
  power += vec3(1.,.9,.68)*smoothstep(.89,1.,charge)*wave;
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
    light *= (.72+charge*(.83+wave*1.35)) * strut * brilliance;
    light += vec3(.045,.061,.068)*glass + vec3(.074,.057,.036)*(1.-strut);
  } else {
    float stripe = abs(r-.981);
    float mark = 1.-smoothstep(.047,.064+radial*3.,abs(fract(a*2.54647909)-.5));
    float tracer = 1.-smoothstep(.001,.003+radial,abs(r-.968));
    float trim = 1.-smoothstep(.001,.002+radial,min(abs(r-.845),abs(r-.993)));
    paint = vec3(.095,.077,.06)*(.54+sheen+2.5*trim);
    light = (amber*.79*mark*(1.-smoothstep(.003,.008+radial,stripe))
      + power*tracer*(.15+charge*(.45+1.8*wave)))*brilliance;
  }
}
`;
