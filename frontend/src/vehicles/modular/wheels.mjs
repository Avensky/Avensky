import * as T from 'three';
const V = T.Vector3,
  X = new V(1, 0, 0);
function array(value, Type) {
  const raw = Uint8Array.from(atob(value), (c) => c.charCodeAt(0));
  return new Type(raw.buffer);
}
export function unpack(source) {
  const g = new T.BufferGeometry();
  g.setAttribute(
    'position',
    new T.BufferAttribute(
      Float32Array.from(array(source.p, Int16Array), (x) => x / 24000),
      3,
    ),
  );
  g.setAttribute('normal', new T.BufferAttribute(array(source.n, Int8Array), 3, true));
  g.setIndex(new T.BufferAttribute(array(source.i, Uint16Array), 1));
  return g;
}
// Detail follows projected diameter. Two separate thresholds prevent flicker at the boundary.
export function nextTier(diameter, previous) {
  if (diameter > 214 || (previous === 0 && diameter >= 176)) return 0;
  if (diameter > 66 || (previous === 1 && diameter >= 49)) return 1;
  return 2;
}
export function fitOf(pack, model) {
  const fit = pack.fit[model];
  if (!fit || Object.keys(fit).sort().join() !== 'FL,FR,RL,RR') throw Error('Four measured hubs required');
  for (const h of Object.values(fit)) {
    if (!(
      h.radius > 0.18 &&
      h.radius < 0.65 &&
      h.width > 0.1 &&
      h.width < 0.5 &&
      Math.abs(new V(...h.axis).length() - 1) < 1e-4 &&
      h.center.every(Number.isFinite)
    ))
      throw Error('Invalid wheel envelope');
  }
  return fit;
}
function rubberStamp() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1024;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#8b8b8b';
  ctx.fillRect(0, 0, 1024, 1024);
  ctx.translate(512, 512);
  function letters(str, offset, size) {
    ctx.font = '900 ' + size + 'px sans-serif';
    ctx.textAlign = 'center';
    for (let i = 0; i < str.length; i++) {
      ctx.save();
      ctx.rotate(offset + ((i - (str.length - 1) / 2) * size * 0.89) / 447);
      ctx.fillStyle = '#373737';
      ctx.fillText(str[i], 2, -428);
      ctx.fillStyle = '#bdbdbd';
      ctx.fillText(str[i], 0, -430);
      ctx.restore();
    }
  }
  letters('A V E N S K Y', 0, 30);
  letters('RADIAL    •    SPORT', Math.PI, 23);
  for (const r of [393, 399, 472, 476, 481, 486]) {
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#505050';
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = '#bababa';
    ctx.beginPath();
    ctx.arc(0, 0, r + 2, 0, Math.PI * 2);
    ctx.stroke();
  }
  for (let n = 0; n < 2; n++) {
    for (let i = 0; i < 84; i++) {
      const a = i * 0.021 + 0.695 + Math.PI * n;
      ctx.save();
      ctx.rotate(a);
      ctx.strokeStyle = i % 4 ? '#999' : '#656565';
      ctx.beginPath();
      ctx.moveTo(0, 407);
      ctx.lineTo(13, 462);
      ctx.stroke();
      ctx.restore();
    }
  }
  return new T.CanvasTexture(canvas);
}
function detailMaterial(mat, stamp, tread) {
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { stamp: { value: stamp }, pattern: { value: tread } });
    s.vertexShader =
      'varying vec3 vWheel;\n' +
      s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvWheel=position;');
    s.fragmentShader =
      'uniform sampler2D stamp;uniform sampler2D pattern;varying vec3 vWheel;\n' +
      s.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
  float r=length(vWheel.yz);
  vec2 tyreUv=vec2(vWheel.x*1.26+.5,atan(vWheel.y,vWheel.z)*2.546479);
  float label=texture2D(stamp,vec2(vWheel.z,vWheel.y)*.5+.5).r;
  float grooves=texture2D(pattern,tyreUv).r;
  diffuseColor.rgb*=mix(label*label*3.05,grooves*1.24,smoothstep(.944,.99,r));`,
      );
  };
}
function discFinish(mat) {
  mat.onBeforeCompile = (s) => {
    s.vertexShader =
      'varying vec2 vDisc;\n' +
      s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvDisc=position.yz;');
    s.fragmentShader =
      'varying vec2 vDisc;\n' +
      s.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
  float r=length(vDisc);
  float a=atan(vDisc.y,vDisc.x);
  float az=fract((a+r*1.65)*3.819718)-.5;
  float hole=length(vec2(az*.125,min(abs(r-.46),abs(r-.51))));
  float trim=step(.341,r)*step(r,.557);
  diffuseColor.rgb*=mix(.21, (.76+.20*sin(r*675.))*smoothstep(.009,.015,hole),trim);`,
      );
  };
}
function makeCaliper() {
  const shape = new T.Shape();
  shape.moveTo(-0.218, -0.45);
  shape.lineTo(-0.169, -0.567);
  shape.quadraticCurveTo(0, -0.649, 0.169, -0.567);
  shape.lineTo(0.22, -0.45);
  shape.lineTo(0.16, -0.383);
  shape.lineTo(0.11, -0.418);
  shape.lineTo(-0.11, -0.418);
  shape.lineTo(-0.163, -0.385);
  shape.closePath();
  const g = new T.ExtrudeGeometry(shape, {
    depth: 0.214,
    bevelEnabled: true,
    bevelSize: 0.022,
    bevelThickness: 0.024,
    bevelSegments: 3,
    curveSegments: 6,
  });
  g.applyMatrix4(new T.Matrix4().makeBasis(new V(0, 1, 0), new V(0, 0, 1), new V(1, 0, 0)));
  return g.translate(0.013, 0, 0);
}

function treadMap() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const c = canvas.getContext('2d');
  c.fillStyle = '#aaa';
  c.fillRect(0, 0, 256, 128);
  c.strokeStyle = '#222';
  c.lineWidth = 7;
  for (const i of [52, 102, 154, 204]) {
    c.beginPath();
    c.moveTo(i, 0);
    c.lineTo(i, 128);
    c.stroke();
  }
  for (let y = -32; y < 160; y += 32)
    for (const x of [0, 52, 104, 156, 208]) {
      c.lineWidth = 4;
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(x + 46, y + (x < 128 ? 13 : -13));
      c.stroke();
    }
  const t = new T.CanvasTexture(canvas);
  t.wrapT = T.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}
function withTread(g) {
  const p = g.getAttribute('position'),
    uv = [];
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i);
    uv.push(x * 1.15 + 0.5, (Math.atan2(y, z) * 16) / Math.PI);
  }
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  return g;
}
// One pool per renderer. All cars use the same immutable geometry, rotor, tire and caliper.
export function wheelPool(pack) {
  const cache = new Map(),
    tread = typeof document === 'undefined' ? null : treadMap();
  const tire = new T.MeshStandardMaterial({
    color: '#292b30',
    roughness: 0.81,
    bumpMap: tread,
    bumpScale: 0.00025,
    side: T.DoubleSide,
  });
  const steel = new T.MeshStandardMaterial({ color: '#88898d', metalness: 0.73, roughness: 0.38 });
  const stamp = tread ? rubberStamp() : null;
  if (stamp) detailMaterial(tire, stamp, tread);
  discFinish(steel);
  const red = new T.MeshStandardMaterial({ color: '#bb3023', metalness: 0.4, roughness: 0.31 });
  function get(id, make) {
    if (!cache.has(id)) cache.set(id, make());
    return cache.get(id);
  }
  function geometry(kind, name, tier) {
    return get(kind + name + tier, () => {
      const g = unpack(pack[kind][name][tier]);
      return kind === 'tire' ? withTread(g) : g;
    });
  }
  function create(model) {
    const fit = fitOf(pack, model),
      root = new T.Group();
    const metal = new T.MeshStandardMaterial({
      color: '#b8bec6',
      metalness: 0.79,
      roughness: 0.295,
      side: T.DoubleSide,
    });
    const add = (geometry, material, name) => {
      const mesh = new T.InstancedMesh(geometry, material, 4);
      mesh.name = name;
      mesh.frustumCulled = false;
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
      root.add(mesh);
      return mesh;
    };
    const rim = add(geometry('rim', model, 1), metal, 'shared rim');
    const rubber = add(geometry('tire', pack.tire[model] ? model : 'brz', 1), tire, 'shared tire');
    const nearRim = add(rim.geometry, metal, 'inspection rim'),
      nearTire = add(rubber.geometry, tire, 'inspection tire');
    nearRim.count = nearTire.count = 1;
    nearRim.visible = nearTire.visible = false;
    let lead = -1,
      lastSpin = 0,
      lastSteer = 0;
    const rotor = add(
      get('disc', () =>
        new T.CylinderGeometry(0.565, 0.565, 0.052, 48).rotateZ(Math.PI / 2).translate(0.115, 0, 0),
      ),
      steel,
      'rotor',
    );
    const caliper = add(
      get('caliper', () => makeCaliper()),
      red,
      'caliper',
    );
    const q = new T.Quaternion(),
      spin = new T.Quaternion(),
      mat = new T.Matrix4(),
      scale = new V(),
      position = new V();
    const hubs = Object.entries(fit).map(([key, h]) => ({
      key,
      center: new V(...h.center),
      out: new T.Quaternion().setFromUnitVectors(
        X,
        new V(...h.axis).normalize().multiplyScalar(Math.sign(h.center[0])),
      ),
      side: Math.sign(h.center[0]),
      scale: new V(h.width, h.radius, h.radius),
    }));
    let frontLift = 0,adjust=null;
    function setFit(tune) {adjust=tune;pose(lastSpin,lastSteer);}
    function pose(angle = 0, steer = 0) {
      lastSpin = angle;
      lastSteer = steer;
      let other = 0;
      hubs.forEach((h, i) => {
        position.copy(h.center);
        if(h.key.startsWith("F")) position.y += frontLift;
        scale.copy(h.scale);
        if(adjust){
          const q=adjust[h.key.startsWith('F')?'front':'rear'];
          position.x+=h.side*q.offset*.001;
          position.z+=q.travel*.001;
          scale.x+=q.width*.001;
        }
        q.setFromAxisAngle(T.Object3D.DEFAULT_UP, h.key.startsWith('F') ? steer : 0).multiply(h.out);
        mat.compose(position, q, scale);
        caliper.setMatrixAt(i, mat);
        q.multiply(spin.setFromAxisAngle(X, angle * h.side));
        mat.compose(position, q, scale);
        rotor.setMatrixAt(i, mat);
        if (i === lead) {
          nearRim.setMatrixAt(0, mat);
          nearTire.setMatrixAt(0, mat);
        } else {
          rim.setMatrixAt(other, mat);
          rubber.setMatrixAt(other++, mat);
        }
      });
      for (const m of root.children) {
        m.instanceMatrix.needsUpdate = true;
        m.boundingSphere = null;
      }
    }
    pose();
    return {
      root,
      hubs,
      setFit,
      setFrontLift(height) { frontLift=height;pose(lastSpin,lastSteer); },
      pose,
      update(setup, tier, nearest = -1) {
        // High in Auto means one full inspection wheel. Retain independent rotors on all four.
        lead = tier === 0 && nearest >= 0 && nearest < 4 ? nearest : -1;
        nearRim.visible = nearTire.visible = lead !== -1;
        rim.count = rubber.count = lead === -1 ? 4 : 3;
        if (lead !== -1) {
          nearRim.geometry = geometry('rim', setup.rim, 0);
          nearTire.geometry = geometry('tire', setup.tire, 0);
          tier = 1;
        }
        pose(lastSpin, lastSteer);
        rim.geometry = geometry('rim', setup.rim, tier);
        rubber.geometry = geometry('tire', setup.tire, tier);
        // Changing geometry invalidates the raycast bounding sphere too.
        rim.boundingSphere = rubber.boundingSphere = null;
        metal.color.set(setup.metal);
        caliper.visible = rotor.visible = tier < 2;
        return root.children.reduce(
          (s, m) =>
            s +
            (m.visible ? (m.count * (m.geometry.index?.count ?? m.geometry.attributes.position.count)) / 3 : 0),
          0,
        );
      },
      dispose() {
        root.removeFromParent();
        for (const m of root.children) m.dispose();
        metal.dispose();
      },
    };
  }
  return {
    create,
    geometry,
    tire,
    dispose() {
      cache.forEach((g) => g.dispose());
      cache.clear();
      stamp?.dispose();
      tread?.dispose();
      tire.dispose();
      steel.dispose();
      red.dispose();
    },
  };
}
