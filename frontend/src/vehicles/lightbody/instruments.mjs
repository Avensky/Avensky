// Original cluster artwork is 896 x 320. Coordinates here are source texels,
// y increasing downwards. The printed MPH scale sweeps 240 degrees.
export const radiansForSpeed=mps=>(150+3*Math.max(0,Math.min(80,mps/.44704)))*Math.PI/180
export const instruments=/* glsl */ `
  vec2 pxDial=lbUv*vec2(896.,320.);
  vec2 hand=pxDial-vec2(585.,159.);
  float r=length(hand);
  // Clear only the printed copper needle. Preserve white ticks, hub and grid.
  float oldDist=abs(dot(hand,vec2(.5,.8660254)));
  if(hand.x<0. && hand.y>0. && oldDist<7. && r<119.)
    face=mix(face,vec3(.003),smoothstep(.001,.021,face.r-face.b));
  vec2 direction=lbDrive.xy;
  float along=dot(hand,direction);
  float widthPx=mix(3.8,.7,clamp((along-19.)/97.,0.,1.));
  float perpendicular=abs(dot(hand,vec2(-direction.y,direction.x)));
  float speedNeedle=(1.-smoothstep(widthPx-aa,widthPx+aa,perpendicular))
                  *smoothstep(19.-aa,19.+aa,along)*(1.-smoothstep(116.-aa,116.+aa,along));
  face=mix(face,vec3(.43,.102,.024),speedNeedle);
  // Use the original blank between upper scales for the telltales.
  if(pxDial.x>384. && pxDial.x<511. && pxDial.y>8. && pxDial.y<51.){
    face=vec3(.002);
    vec2 p=pxDial-vec2(447.,29.);
    float x=abs(p.x);
    float arrow=max(min(x-28.,46.-x)-max(0.,abs(p.y)-3.)*5.,
                    min(x-42.,55.-x-abs(p.y)));
    float blink=p.x<0.?lbDrive.z:lbDrive.w;
    vec3 signalColor=vec3(.038,1.,.19)*smoothstep(-aa,aa,arrow)*(.01+blink*1.32);
    float shell=abs(length((p-vec2(1.,0.))*vec2(.81,1.))-10.)-1.35;
    float rays=max(abs(p.x+9.)-6.5,abs(p.y-5.*clamp(floor(p.y/5.+.5),-1.,1.))-1.15);
    float beam=min(rays,min(max(shell,1.-p.x),max(abs(p.x)-1.1,abs(p.y)-10.)));
    totalEmissiveRadiance+=signalColor+vec3(.026,.32,1.)*(.018+lbMainBeam*1.8)*(1.-smoothstep(-aa,aa,beam));
  }`
