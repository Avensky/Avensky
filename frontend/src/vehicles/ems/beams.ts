import { AdditiveBlending, Mesh, PlaneGeometry, ShaderMaterial } from "three";

// Each Shvan socket contains two sealed beams 160 mm apart. Keep one
// projector per side, aligned to the outer low or the inner driving beam.
export function emsBeamX(id:string, housingX:number, high:boolean) {
  return id==="review-shvan-92"
    ? housingX + Math.sign(housingX)*(high ? -.08 : .08)
    : housingX;
}

// The inspection pad is flat. Draw both short pools in one pass, without
// allocating shadow maps, adding scene lights, or changing the vehicle bounds.
export function inspectionBeams(id:string, mount:number[], floor:number) {
  const geometry=new PlaneGeometry(4,3);
  const material=new ShaderMaterial({
    name:"EMS inspection beams", transparent:true, depthWrite:false, toneMapped:false,
    blending:AdditiveBlending,
    uniforms:{high:{value:0}, center:{value:0}},
    vertexShader:`
      varying vec2 pad;
      void main() {
        pad=vec2(position.x,1.5-position.y);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      uniform float high;
      uniform float center;
      varying vec2 pad;
      void main() {
        float d=pad.y;
        float spread=.13+d*mix(.39,.24,high);
        float across=(abs(pad.x)-center-d*.02)/spread;
        float beam=exp(-2.*across*across)*smoothstep(.04,.47,d);
        beam*=1.-smoothstep(.55,2.18+.82*high,d);
        gl_FragColor=vec4(1.,.94,.81,beam*(.29+.17*high));
        #include <colorspace_fragment>
      }`,
  });
  const mesh=new Mesh(geometry,material);
  mesh.name="EMS inspection spill";
  mesh.rotation.x=-Math.PI/2;
  mesh.position.set(0,floor+.006,mount[2]+1.5);
  mesh.visible=false;
  mesh.raycast=()=>{};
  return {
    mesh,
    update(enabled:boolean,high:boolean) {
      mesh.visible=enabled;
      material.uniforms.high.value=Number(high);
      material.uniforms.center.value=Math.abs(emsBeamX(id,mount[0],high));
    },
    dispose() {
      mesh.removeFromParent();
      geometry.dispose();
      material.dispose();
    },
  };
}
