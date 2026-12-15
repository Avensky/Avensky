import { DoubleSide, Mesh, ShaderMaterial, type Object3D } from "three";

// Real dimensions in meters. A garage-size vehicle keeps its regular finish.
export const needsProjection = (size: readonly number[]) =>
  Math.max(size[0], size[2]) > 6.5 || size[1] > 3.4;

export function projectShowroomModel(root: Object3D) {
  // One unlit material, independent of room lighting. Screen-space scan lines
  // stay legible across everything from a delivery truck to an ocean liner.
  const projection = new ShaderMaterial({
    name: "Garage hologram",
    side: DoubleSide,
    transparent: true,
    depthWrite: true,
    toneMapped: false,
    vertexShader: `
      varying vec3 vNormalView;
      varying vec3 vEye;
      #include <common>
      #include <morphtarget_pars_vertex>
      #include <skinning_pars_vertex>
      void main(){
        #include <beginnormal_vertex>
        #include <morphinstance_vertex>
        #include <morphnormal_vertex>
        #include <skinbase_vertex>
        #include <skinnormal_vertex>
        #include <defaultnormal_vertex>
        #include <begin_vertex>
        #include <morphtarget_vertex>
        #include <skinning_vertex>
        #include <project_vertex>
        vNormalView=normalize(transformedNormal);
        vEye=-mvPosition.xyz;
      }`,
    fragmentShader: `
      varying vec3 vNormalView;
      varying vec3 vEye;
      void main(){
        vec3 n=normalize(vNormalView);
        float rim=pow(1.0-abs(dot(n,normalize(vEye))),2.0);
        float sky=clamp(.42+.52*n.y+.18*n.x,.0,1.);
        float scan=.78+.22*smoothstep(.05,.41,fract(gl_FragCoord.y/4.0));
        vec3 tint=mix(vec3(.004,.078,.19),vec3(.056,.68,.93),sky);
        gl_FragColor=vec4((tint+rim*vec3(.14,.63,1.))*scan,.74+.24*rim);
        #include <colorspace_fragment>
      }`,
  });
  projection.forceSinglePass = true;
  const saved = new Map<Mesh, Mesh["material"]>();
  root.traverseVisible(node => {
    if (!(node instanceof Mesh)) return;
    saved.set(node, node.material);
    node.material = projection;
  });
  return () => {
    for (const [node, material] of saved) if (node.material === projection) node.material = material;
    saved.clear();
    projection.dispose();
  };
}
