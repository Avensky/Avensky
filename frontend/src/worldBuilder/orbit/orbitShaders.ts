// A single analytical sphere projection serves the desk and full-screen view.
export const vertex = `
varying vec2 v;
uniform bool focus;
void main(){
  v = uv * 2.0 - 1.0;
  if(focus) gl_Position = vec4(v,0.,1.);
  else {
    vec4 center = modelViewMatrix * vec4(0.,0.,0.,1.);
    center.xy += .43 * v;
    gl_Position = projectionMatrix * center;
  }
}`;

export const fragment = `
varying vec2 v;
uniform sampler2D day, clouds, moon;
uniform vec2 angle, extent, center;
uniform float radius, blend, phase;
uniform bool focus;
const float PI = 3.14159265;
vec2 globeUV(vec3 n, vec2 a){
  float c=cos(a.y),s=sin(a.y);
  return vec2(.5+(atan(n.x,n.z*c-n.y*s)+a.x)/(2.*PI),
              .5+asin(clamp(n.z*s+n.y*c,-1.,1.))/PI);
}
void main(){
  vec2 p = focus ? (v-center)*extent/radius : v*1.16;
  float d=length(p);
  vec3 light=normalize(vec3(-.79,.32,.6));
  vec3 color=vec3(.004,.012,.034);
  float opacity=blend;
  if(focus){
    vec2 cell=floor(v*extent*330.);
    float seed=fract(sin(dot(cell,vec2(12.99,78.23)))*43758.);
    color+=step(.9992,seed)*.56;
    float sun=length((v-vec2(-.79,.48))*extent);
    color+=vec3(1.,.66,.32)*(.026/max(.014,sun))*exp(-sun*3.);
    color+=1.-smoothstep(.026,.031,sun);
    vec2 m=(v-vec2(.77,.62))*extent/.087;
    if(length(m)<1.){
      vec3 n=vec3(m,sqrt(max(0.,1.-dot(m,m))));
      color=texture2D(moon,globeUV(n,vec2(.16,0.))).rgb*(.13+.95*max(dot(n,light),0.));
    }
  }
  if(d<=1.){
    vec3 n=vec3(p,sqrt(max(0.,1.-d*d)));
    vec2 coord=globeUV(n,angle);
    vec3 land=texture2D(day,coord).rgb;
    float ocean=smoothstep(.006,.09,land.b-land.r);
    vec4 cloud=texture2D(clouds,coord+vec2(phase,0.));
    float haze=cloud.r*cloud.a;
    float lit=max(dot(light,n),0.);
    color=mix(land,vec3(.97,.99,1.),haze*.87)*(.105+1.14*sqrt(lit));
    color+=ocean*vec3(.8,.95,1.)*pow(max(dot(n,normalize(light+vec3(0.,0.,1.))),0.),70.)*.48;
    color+=vec3(.15,.58,1.)*pow(1.-n.z,2.6)*(.36+lit);
    float scan=.91+.09*sin(p.y*178.);
    vec2 grid=abs(fract(coord*vec2(24.,12.)+.5)-.5);
    float line=1.-smoothstep(.0,.016,min(grid.x,grid.y));
    vec3 holo=vec3(.06,.81,1.)*(.17+dot(color,vec3(.36,.94,.7))+.23*line)*scan;
    color=mix(holo,color,blend);
    opacity=mix(.85,1.,blend);
  } else {
    float halo=exp(-28.*(d-1.));
    color+=vec3(.06,.46,.84)*halo;
    opacity=max(opacity,halo);
  }
  gl_FragColor=vec4(color,opacity);
  #include <colorspace_fragment>
}`;

export const schematic = `
varying vec2 v;
void main(){
  vec2 p=v*vec2(1.82,1.);
  float r=length(p);
  vec2 g=abs(fract(p*9.+.5)-.5);
  float ink=.15*(1.-smoothstep(.0,.04,min(g.x,g.y)));
  ink+=1.-smoothstep(.0,.018,min(abs(r-.72),abs(r-.81)));
  ink+=step(.84,r)*step(r,.91)*step(.78,cos(atan(p.y,p.x)*96.));
  ink+=step(1.06,abs(p.x))*step(abs(p.x),1.61)*step(.8,cos(p.y*42.))*.5;
  ink+=step(.965,max(abs(v.x),abs(v.y)));
  gl_FragColor=vec4(vec3(.012,.062,.104)+vec3(.08,.69,.92)*ink,1.);
  #include <colorspace_fragment>
}`;
