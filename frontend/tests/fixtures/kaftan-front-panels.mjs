import { BufferGeometry, Float32BufferAttribute, Uint16BufferAttribute } from "three";

/** Small authored-pattern fixture, with separate garment and pleat-border skinning. */
export function kaftanFrontPanelFixture(style = "03", { pelvis = 0, leftJoint = 1, rightJoint = 2, decimated = false } = {}) {
  const parts = new Map(), lips = { left: [], right: [] };
  const add = (part, side, rows, innerU, outerU, bottomV, topV, record = false) => {
    const data = parts.get(part) ?? { position: [], uv: [], index: [], skinIndex: [], skinWeight: [] };
    parts.set(part, data);
    const first = data.position.length / 3;
    for (const [row, [y, z, inner = .003]] of rows.entries()) {
      const v = topV + (bottomV - topV) * row / (rows.length - 1);
      const leg = Math.max(0, Math.min(.85, (.96 - y) * 2));
      for (const edge of [0, 1]) {
        data.position.push(side * (edge ? .047 : inner), y, z + (edge ? .009 : 0));
        data.uv.push(edge ? outerU : innerU, v);
        data.skinIndex.push(pelvis, side < 0 ? leftJoint : rightJoint, 0, 0);
        data.skinWeight.push(1 - leg, leg, 0, 0);
      }
      if (record) lips[side < 0 ? "left" : "right"].push({ part, vertex: first + row * 2 });
      if (row) {
        const a = first + (row - 1) * 2, b = a + 2;
        if (side < 0) data.index.push(a, a + 1, b, a + 1, b + 1, b);
        else data.index.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
  };
  const simplify = rows => decimated ? rows.filter((_, index) => index % 2 === 0 || index === rows.length - 1) : rows;
  if (style === "03") {
    const rows = [[.970, .133, 0], [.92, .119], [.85, .112], [.77, .106], [.69, .108], [.604, .111]];
    add("trim", -1, simplify(rows), .714623, .6903, .4373, .186672, true);
    add("trim", 1, simplify(rows.map(([y, z, inner], index) => [y - (index === rows.length - 1 ? .0005 : 0), z, inner])), .721469, .74579, .4373, .186672, true);
    add("fabric", -1, [[1.06, .129, .036], [.9, .12, .036], [.7, .116, .036], [.636, .116, .036]], .16578, .12, .99557, .72);
    add("fabric", 1, [[1.06, .129, .036], [.9, .12, .036], [.7, .116, .036], [.636, .116, .036]], .21643, .26, .99557, .72);
  } else {
    const rows = [[1.074, .129], [.98, .14], [.86, .12], [.74, .13], [.634, .138]];
    add("fabric", -1, simplify(rows), .565652, .53575, .95654, .653336, true);
    add("fabric", 1, simplify(rows.map(([y, z], index) => [y - (index === 0 ? .006 : index === rows.length - 1 ? .0004 : 0), z])), .568559, .59846, .95654, .653336, true);
    add("trim", -1, [[.634, .1382], [.624, .142], [.614, .146]], .56224, .535, .97454, .95859, true);
    add("trim", 1, [[.6336, .1382], [.6236, .142], [.6138, .146]], .57198, .600, .97454, .95859, true);
  }
  const geometries = Object.fromEntries([...parts].map(([part, data]) => {
    const geometry = new BufferGeometry().setAttribute("position", new Float32BufferAttribute(data.position, 3))
      .setAttribute("uv", new Float32BufferAttribute(data.uv, 2)).setIndex(data.index)
      .setAttribute("skinIndex", new Uint16BufferAttribute(data.skinIndex, 4))
      .setAttribute("skinWeight", new Float32BufferAttribute(data.skinWeight, 4));
    geometry.computeVertexNormals(); geometry.computeTangents();
    return [part, geometry];
  }));
  return { ...geometries, lips };
}

/** The pointed pleat also has two narrow, independently skinned outer joins. */
export function kaftanFrontJoinFixture() {
  const f = kaftanFrontPanelFixture("03"), joins = { left: { fabric: [], trim: [] }, right: { fabric: [], trim: [] } };
  const rows = {
    fabric: [[.970, .133, 0], [.93, .117, .038], [.78, .109, .030], [.636, .112, .024]],
    trim: [[.970, .133, 0], [.93, .117, .036], [.86, .111, .032], [.77, .106, .028], [.636, .112, .022], [.604, .111, .022]]
  };
  for (const part of ["fabric", "trim"]) {
    const g = f[part], p = g.attributes.position, uv = g.attributes.uv, weights = g.attributes.skinWeight;
    for (const [sideIndex, side] of [-1, 1].entries()) for (const [row, [y, z, edge]] of rows[part].entries()) {
      const first = (sideIndex * rows[part].length + row) * 2;
      const inner = part === "fabric" ? edge : row ? .003 : 0, outer = part === "fabric" ? .070 : edge;
      p.setXYZ(first, side * inner, y, z); p.setXYZ(first + 1, side * outer, y, z);
      const leg = Math.max(0, Math.min(.85, (.96 - y) * 2));
      weights.setXYZW(first, 1 - leg, leg, 0, 0); weights.setXYZW(first + 1, 1 - leg, leg, 0, 0);
      if (part === "fabric") {
        const v = .769535 + row / (rows.fabric.length - 1) * (.99557 - .769535);
        uv.setXY(first, row ? side < 0 ? .16578 : .21643 : .192108, v);
        uv.setXY(first + 1, side < 0 ? .12 : .26, v);
      } else {
        const v = [.186672, .21428, .27313, .32398, .41270, .4373][row];
        uv.setXY(first, side < 0 ? .714623 : .721469, v);
        uv.setXY(first + 1, row ? side < 0 ? .6903 : .74579 : side < 0 ? .714623 : .721469, v);
      }
      if (part === "fabric" || row < rows.trim.length - 1)
        joins[side < 0 ? "left" : "right"][part].push({ part, vertex: first + (part === "trim" ? 1 : 0) });
    }
    // The fabric shares its apex; each pleat keeps the UV seam at that point.
    let indices = Array.from(g.index.array);
    if (part === "fabric") {
      indices = indices.map(i => i === rows.fabric.length * 2 ? 0 : i);
      joins.right.fabric[0].vertex = 0;
    }
    const kept = [];
    for (let face = 0; face < indices.length; face += 3) {
      const a = indices[face], b = indices[face + 1], c = indices[face + 2];
      const ab = [p.getX(b) - p.getX(a), p.getY(b) - p.getY(a), p.getZ(b) - p.getZ(a)];
      const ac = [p.getX(c) - p.getX(a), p.getY(c) - p.getY(a), p.getZ(c) - p.getZ(a)];
      if (Math.hypot(ab[1] * ac[2] - ab[2] * ac[1], ab[2] * ac[0] - ab[0] * ac[2], ab[0] * ac[1] - ab[1] * ac[0]) > 1e-12) kept.push(a, b, c);
    }
    g.setIndex(kept); g.computeVertexNormals(); g.computeTangents();
  }
  return { ...f, joins };
}
