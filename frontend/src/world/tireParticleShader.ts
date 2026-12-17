export const vertexShader = `
  attribute vec3 velocity;
  attribute vec2 birth;
  uniform float seconds, pixels;
  varying float opacity, smoke;
  void main() {
    float age = seconds - birth.x;
    float life = age / .46;
    vec3 p = position + velocity * age;
    smoke = birth.y < 0. ? 1. : 0.;
    p.y -= (1.-smoke) * 4.905 * age * age;
    vec4 v = viewMatrix * vec4(p, 1.);
    gl_Position = projectionMatrix * v;
    bool mist = gl_VertexID % 3 != 0;
    float size = smoke > .5 ? .28 + 1.42 * life : (mist ? .24 + .92 * life : .026);
    gl_PointSize = clamp(size * pixels * projectionMatrix[1][1] / max(1., -v.z), 1., 92.);
    float fade = smoothstep(1.2, 3., -v.z) * (1. - smoothstep(32., 55., -v.z));
    opacity = (smoke > .5 ? .18 : (mist ? .14 : .44)) * abs(birth.y) * fade * (1. - smoothstep(.04, 1., life));
    if (life >= 1. || life < 0.) gl_Position = vec4(2., 2., 2., 1.);
  }`;

export const fragmentShader = `
  varying float opacity, smoke;
  uniform float light;
  void main() {
    vec2 d = gl_PointCoord * 2. - 1.;
    float blur = max(0., 1. - dot(d,d));
    gl_FragColor = vec4(mix(vec3(.68, .81, .89), vec3(.78,.77,.75),smoke) * light, opacity * blur * blur);
    #include <colorspace_fragment>
  }`;
