import type { MeshStandardMaterial } from "three";

// The opaque reflector and the instanced light must agree on the moulding
// centres. Work in local metres, before any door, body or camera transform.
const mouldings = `
  vec2 tcHead(vec2 p) {
    return p - vec2(p.x > .532 ? .622 : .4415, -.0678);
  }
  vec2 tcCell(vec2 p) {
    float column=p.x<.340 ? .314 : p.x<.415 ? .377 : p.x<.511 ? .463 :
                 p.x<.588 ? .5495 : p.x<.639 ? .614 : .665;
    return p-vec2(column,.101+.0478*floor((p.y-.101)/.0478+.5));
  }
  // Fade sub-pixel flutes in the chase view. Keep the broad optical zones.
  float tcRib(float cycles) {
    return cos(6.2831853*cycles)*(1.-smoothstep(.16,.56,fwidth(cycles)));
  }
  float tcGlass(vec2 q) {
    float upper=smoothstep(.006,.009,q.y);
    float rib=tcRib(q.x*mix(184.,258.,upper));
    float bands=tcRib(q.y*47.);
    return .18*rib+.075*bands+.065*tcRib(q.y*382.)+.09*tcRib(q.x*74.);
  }
  float tcPrisms(vec2 q) {
    float u=tcRib(q.x*190.), v=tcRib(q.y*212.);
    return .19*u+.11*v+.16*u*v+.08*tcRib(q.y*94.);
  }
`;

// Shade the silvered bowl under the original glass. The highlight on
// the clear outer cover remains free to move as the camera turns.
const reflectors = `
  vec3 p=vec3(abs(tcPosition.x),tcPosition.yz);
  bool head=p.z>2.027 && p.z<2.060 && p.x>.35 && p.x<.71 && p.y>-.129 && p.y<-.01;
  bool signal=p.z>2.050 && p.z<2.078 && p.x>.4 && p.x<.585 && p.y>-.232 && p.y<-.175;
  bool rear=p.z< -1.970 && p.x>.28 && p.x<.70 && p.y>.024 && p.y<.175;
  if (head || signal || rear) {
    normal=normalize(tcFace);
    if (head) {
      vec2 q=tcHead(p.xy);
      vec2 uv=q/vec2(.078,.048);
      float rim=max(abs(uv.x),abs(uv.y));
      float radial=length(q);
      float flutes=tcGlass(q);
      float shoulder=1.-smoothstep(.80,.94,rim);
      float lip=smoothstep(.87,.92,rim)*(1.-smoothstep(.945,1.,rim));
      float ring=1.-smoothstep(.001,.003,abs(radial-.034));
      float cap=1.-smoothstep(.007,.010,radial);
      float bowl=.186+.10*sin(uv.y*5.-.8)+.13*ring+.047*tcRib(q.x*32.);
      bowl+=.14*(1.-smoothstep(.002,.006,abs(q.y+.020)))*smoothstep(.012,.035,abs(q.x));
      bowl=mix(bowl,.012+.17*smoothstep(-.006,.004,q.y),cap);
      float silver=.013+shoulder*bowl*(1.+1.35*flutes)+.36*lip;
      diffuseColor.rgb=vec3(.89,.95,1.)*silver;
      roughnessFactor=.27+.12*flutes-.09*lip;
      metalnessFactor=.38;
    } else {
      vec2 q=signal ? p.xy-vec2(.495,-.202) : tcCell(p.xy);
      float prism=tcPrisms(q);
      float cup=1.-smoothstep(.001,.026,length(q));
      float edge=smoothstep(.016,.022,abs(q.y));
      bool clear=rear && p.x<.34;
      vec3 pigment=clear ? vec3(.46,.51,.55) : signal || p.x>.588 ?
        vec3(.45,.074,.001) : vec3(.215,.001,.004);
      diffuseColor.rgb=pigment*(.56+.59*cup+prism)*(1.-.60*edge);
      roughnessFactor=.30-.09*prism;
      metalnessFactor=.34;
    }
  }
`;

// The trim atlas shares the mirror inlays and door seals. Restrict this
// finish to the centre grille, headlight bezels and tail lamp dividers.
const surrounds = `
  vec3 p=vec3(abs(tcPosition.x),tcPosition.yz);
  bool grille=p.x<.352 && p.y>-.130 && p.y<-.003 && p.z>2.033 && p.z<2.116;
  bool bezel=p.x>.35 && p.x<.72 && p.y>-.135 && p.y<-.004 && p.z>2.02 && p.z<2.06;
  bool tail=p.x>.276 && p.x<.71 && p.y>.015 && p.y<.187 && p.z< -1.97;
  if (grille || bezel || tail) {
    normal=normalize(tcFace);
    float slat=grille ? .5+.5*tcRib((p.y+.067)*65.) : .5;
    diffuseColor.rgb=vec3(.014,.016,.018)*(.11+2.3*slat*slat);
    roughnessFactor=.64;
    metalnessFactor=.46;
  }
`;

export function fitTimecarLamps(material: MeshStandardMaterial, trim: boolean) {
  const before = material.onBeforeCompile, key = material.customProgramCacheKey();
  material.customProgramCacheKey = () => key + (trim ? "|timecar-bezels" : "|timecar-reflectors");
  material.onBeforeCompile = function(shader, renderer) {
    before.call(this, shader, renderer);
    // The outer ends of the black rear rub strip share normals with its
    // top and bottom folds. Keep its centre, UVs and all lamp trim intact.
    if (trim) shader.vertexShader = shader.vertexShader.replace("#include <beginnormal_vertex>", `
      #include <beginnormal_vertex>
      float rubberEnd=position.y<-.20 ? -1.87 : -1.88;
      if (abs(position.x)>.75 && position.z<rubberEnd && position.z> -2.04 &&
          position.y>-.225 && position.y<-.04) {
        float turn=smoothstep(1.95,2.05,-position.z);
        objectNormal=normalize(vec3(sign(position.x),1.6*(position.y+.12),-.17-.28*turn));
      }
    `);
    const varying = "varying vec3 tcPosition, tcFace;\n";
    shader.vertexShader = varying + shader.vertexShader.replace("#include <begin_vertex>", `
      #include <begin_vertex>
      tcPosition=position;
      // The donor normals wrap the bezel corners across the whole lens.
      // Respect the rake of each housing and keep highlights in view space.
      vec3 faceAxis=position.z>0. ? vec3(0.,.12,1.) : vec3(0.,.24,-1.);
      #ifdef USE_INSTANCING
        faceAxis=mat3(instanceMatrix)*faceAxis;
      #endif
      tcFace=normalMatrix*faceAxis;
      ${trim ? `
        // Two opposite-wound floating triangles over the continuous grille.
        if (gl_VertexID>=8458 && gl_VertexID<=8463 && position.z>2.08 && abs(position.x)<.352)
          transformed=vec3(0.);
      ` : `
        if (position.z < -1.97 && abs(position.x)>.588 && abs(position.x)<.70 &&
            position.y>.024 && position.y<.175) transformed.z -= ${timecarTurnClearance};
      `}
    `);
    shader.fragmentShader = varying + mouldings + shader.fragmentShader.replace("#include <lights_physical_fragment>", `
      { ${trim ? surrounds : reflectors} }
      #include <lights_physical_fragment>
    `);
  };
}

// The tapered amber panes intersect the upper divider. Keep the reflector,
// cover and flash together, leaving the side markers in their own recesses.
export const timecarTurnClearance = .0036;

export function fitTimecarAmber(material: MeshStandardMaterial) {
  const before = material.onBeforeCompile, key = material.customProgramCacheKey();
  material.customProgramCacheKey = () => key + "|timecar-turn";
  material.onBeforeCompile = function(shader, renderer) {
    before.call(this, shader, renderer);
    shader.vertexShader = shader.vertexShader.replace("#include <begin_vertex>",
      `#include <begin_vertex>\n if(position.z < -1.97) transformed.z -= ${timecarTurnClearance};`);
  };
}

// Signal power comes from the existing per-instance channels. Preserve the
// dark gasket, stepped reflector and ribbing at full brightness as well.
export const timecarEmission = mouldings + `
  // Start with the vertex color and refine it in place. A single exit
  // avoids an uninitialized return temporary on the D3D shader path.
  void tcLight(vec2 p, float role, inout vec4 lit) {
    if (role==1.) {
      vec2 q=tcHead(p);
      vec2 uv=abs(q)/vec2(.078,.048);
      float lens=1.-smoothstep(.80,.97,max(uv.x,uv.y));
      float hot=1.-smoothstep(.03,.92,length(q/vec2(.066,.041)));
      float ribs=tcGlass(q);
      vec3 beam=mix(vec3(1.,.66,.32),vec3(1.,.985,.91),hot);
      lit=vec4(beam*(.92+.08*hot+.24*ribs),lens*min(1.,.54+.58*hot+.50*ribs));
    } else if (p.x<=.72 && (role==4. || role==11. || role==6. || role==7.)) {
      // Front indicators are below the sealed beams. Keep the separate
      // amber side markers on their original signal and surface.
      vec2 q=p.y<0. ? p-vec2(.495,-.202) : tcCell(p);
      float flare=1.-smoothstep(.001,.028,length(q));
      float prism=tcPrisms(q);
      float rim=1.-.38*smoothstep(.016,.022,abs(q.y));
      if (role==4.) {
        lit.rgb=mix(vec3(.81,.001,.004),vec3(1.,.036,.008),flare*step(.8,lit.a));
      } else if (role==11.) lit.rgb=vec3(.94,.97,1.);
      else lit.rgb=mix(vec3(1.,.18,.002),vec3(1.,.50,.027),flare);
      lit.a*=rim*clamp(.77+.30*flare+.50*prism,.38,1.);
      lit.rgb*=.95+.12*prism;
    }
  }
`;
