import { AdditiveBlending, BufferGeometry, Float32BufferAttribute, Mesh, ShaderMaterial } from "three";

// Small front-facing halos on the fitted glass. Depth testing hides the far
// bank behind the roof. One merged draw, no extra Light objects per vehicle.
export function warningGlow(vito:boolean, lamps:ShaderMaterial) {
  const positions:number[]=[], corners:number[]=[], faces:number[]=[];
  const indices:number[]=[];
  function panel(x:number,y:number,z:number,nx:number,nz:number,w:number,h:number) {
    const i=positions.length/3;
    for (const u of [-1,1]) for (const v of [-1,1]) {
      // Store only the physical centres in position. The soft fringe is
      // screen detail and must not extend vehicle or framing measurements.
      positions.push(x,y,z);
      faces.push(nx,nz);
      corners.push(u,v,w,h);
    }
    indices.push(i,i+2,i+1,i+2,i+3,i+1);
  }
  for (const s of [-1,1]) {
    const x=s*(vito?.339:.415), y=vito?2.409:2.199;
    panel(x,y,vito?.165:1.128,0,1,.41,.18);
    panel(x,y,vito?-.027:.933,0,-1,.41,.18);
    panel(s*(vito?.591:.655),y,vito?.07:1.03,s,0,.19,.15);
    if (vito) {
      // Pair of cylindrical rear corner beacons.
      panel(s*.377,2.364,-2.171,0,-1,.115,.115);
      panel(s*.419,2.364,-2.128,s,0,.115,.115);
    } else {
      // Two forward, four side and two aft warning heads per side.
      panel(s*.418,1.995,1.526,0,1,.16,.128);
      panel(s*.583,1.995,1.513,0,1,.16,.128);
      panel(s*.784,2.138,.186,s,0,.17,.128);
      panel(s*.784,2.138,-.005,s,0,.17,.128);
      panel(s*.760,2.138,-1.538,s,0,.17,.128);
      panel(s*.770,2.138,-1.346,s,0,.17,.128);
      panel(s*.528,2.158,-1.965,0,-1,.14,.11);
      panel(s*.527,2.062,-2.019,0,-1,.14,.11);
    }
  }
  const geometry=new BufferGeometry();
  geometry.setAttribute("position",new Float32BufferAttribute(positions,3));
  geometry.setAttribute("corner",new Float32BufferAttribute(corners,4));
  geometry.setAttribute("outward",new Float32BufferAttribute(faces,2));
  geometry.setIndex(indices);
  const material=new ShaderMaterial({
    name:"EMS warning halos", uniforms:lamps.uniforms,
    transparent:true, depthWrite:false, blending:AdditiveBlending, toneMapped:false,
    vertexShader:`
      attribute vec4 corner;
      attribute vec2 outward;
      uniform float negative, positive;
      varying vec2 offset;
      varying float power;
      void main() {
        offset=corner.xy;
        power=position.x<0.?negative:positive;
        vec3 axis=vec3(outward.y,0.,-outward.x);
        vec3 p=position+axis*corner.x*corner.z+vec3(0.,corner.y*corner.w,0.);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
    fragmentShader:`
      varying vec2 offset;
      varying float power;
      void main() {
        float r2=dot(offset,offset);
        float soft=1.-smoothstep(.02,1.,r2);
        vec3 tint=${vito?"vec3(.045,.31,1.)":"vec3(1.,.048,.016)"};
        gl_FragColor=vec4(tint,power*soft*soft*.57);
        #include <colorspace_fragment>
      }`,
  });
  const mesh=new Mesh(geometry,material);
  mesh.name="EMS warning halos";
  mesh.renderOrder=5;
  mesh.raycast=()=>{};
  return mesh;
}
