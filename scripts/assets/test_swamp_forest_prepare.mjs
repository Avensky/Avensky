import assert from "node:assert/strict";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { normalizeSwampObj, parseSwampObj, readPrivateSource } from "./swamp_forest_prepare.mjs";

const source = `# Unit label is retained, not used as a world scale.
mtllib sample.mtl
v 10 -5 20
v 12 -5 20
v 10 5 22
vt 0 -2
vt 1 0
vt 0 383.000244
vn 0 0 1
usemtl leaves
f -3/1/1 -2/2/1 -1/3/1
`;

test("the strict OBJ reader preserves relative indices, material groups and repeating UVs", () => {
  const mesh = parseSwampObj(source);
  assert.equal(mesh.triangles, 1);
  assert.deepEqual(mesh.groups.get("leaves")[0].map(corner => corner[0]), [0, 1, 2]);
  const normalized = normalizeSwampObj(mesh, 2);
  assert.deepEqual(normalized.root, [11, -5, 20]);
  assert.equal(normalized.scale, .2);
  assert.equal(normalized.bounds.min[1], 0);
  assert.equal(normalized.bounds.max[1], 2);
  assert.deepEqual([...normalized.primitives[0].uv], [0, -2, 1, 0, 0, Math.fround(383.000244)]);
});

test("bad attributes, topology, material paths and corner indices fail closed", () => {
  for (const [text, error] of [
    [source.replace("v 10 -5 20", "v NaN -5 20"), /finite/],
    [source.replace("v 10 -5 20", "v Infinity -5 20"), /finite/],
    [source.replace("-3/1/1", "0/1/1"), /index/],
    [source.replace("-3/1/1", "4/1/1"), /out of range/],
    [source.replace("-3/1/1", "-4/1/1"), /out of range/],
    [source.replace("-3/1/1", "-3//1"), /corner requires/],
    [source.replace("-1/3/1", "-1/3/1 -3/1/1"), /triangulate/],
    [source.replace("sample.mtl", "../sample.mtl"), /unsafe material/],
    [source.replace("vn 0 0 1", "vn 0 0 0"), /unit vectors/],
    [source.replace("v 10 5 22", "v 11 -5 20"), /degenerate/],
  ]) assert.throws(() => parseSwampObj(text), error);
});

test("private source readers reject traversal and escaped symlinks", async () => {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), "swamp-private-test-"));
  try {
    const root = path.join(temp, "source"); await fs.mkdir(root);
    await fs.writeFile(path.join(root, "inside.obj"), source);
    await fs.writeFile(path.join(temp, "outside.obj"), source);
    const receipt = await readPrivateSource(root, "inside.obj");
    assert.equal(receipt.receipt.size, Buffer.byteLength(source));
    for (const unsafe of ["../outside.obj", "/outside.obj", "sub/../inside.obj", "sub\\inside.obj"])
      await assert.rejects(() => readPrivateSource(root, unsafe), /Unsafe/);
    await fs.symlink(path.join(temp, "outside.obj"), path.join(root, "escape.obj"));
    await assert.rejects(() => readPrivateSource(root, "escape.obj"), /escapes/);
  } finally { await fs.rm(temp, { recursive: true, force: true }); }
});
