"""Restore the original workshop coordinate frame of the pinned TRD Pro donor."""
from hashlib import sha256
from pathlib import Path
import json
import sys

from FitKit import build as mount
from TrophyBody import Trophy
from TrophyRig import Rig

from SingleCab import Build, SOURCE, encode, unpack

NORMALIZED = '04e7929d2bc63f0a4b6d84ef77a98decaa1214cc3c786e00d079b522d24fb6db'
SINGLE = '06f8191b479867c1bfe4ca222a3014d1eeb85009b1809194c3e62d5da2c07eae'


def restore(payload):
    if sha256(payload).hexdigest() != NORMALIZED:
        raise ValueError('Expected the registered 2024 TRD Pro')
    doc, data = unpack(payload)
    del doc['asset']['extras']
    nodes = doc['nodes']
    doc['scenes'][0]['nodes'] = nodes[334]['children']
    del nodes[334:]
    for node in nodes:
        old_name = node.pop('extras')['avenlab']['sourceName']
        if old_name is None:
            del node['name']
        else:
            node['name'] = old_name
    for material in doc['materials']:
        del material['extras']

    # Preserve decimal JSON spelling for the second group of source bounds.
    for accessor in doc['accessors'][274:]:
        for bound in ('min', 'max'):
            if bound in accessor:
                accessor[bound] = list(map(float, accessor[bound]))

    # The exporter moved the ten unchanged images after all geometry,
    # leaving four-byte placeholders at their previous buffer view IDs.
    views = doc['bufferViews']
    for image, old in zip(doc['images'], (*range(6), *range(90, 94)), strict=True):
        views[old] = views[image['bufferView']]
        image['bufferView'] = old
    del views[659:]
    restored = bytearray()
    for view in views:
        offset = view['byteOffset']
        view['byteOffset'] = len(restored)
        restored.extend(data[offset:offset + view['byteLength']])
        restored.extend(bytes(-len(restored) % 4))
    original = encode(doc, restored)
    if sha256(original).hexdigest() != SOURCE:
        raise ValueError('Reconstructed TRD Pro donor mismatch')
    return original


def single_cab(payload):
    truck = Build(restore(payload))
    truck.cab()
    result = truck.compact()
    if sha256(result).hexdigest() != SINGLE:
        raise ValueError('Single cab geometry or material mismatch')
    return result



def verify_model(payload):
    doc, binary = unpack(payload)
    names = {n["name"] for n in doc["nodes"] if "name" in n}
    required = {"TT27_Sprung", "SPARE_L", "SPARE_R", "T27_Hood", "T27_Door_L", "T27_Door_R"}
    required.update(f"{tag}_{part}" for tag in ("FL", "FR", "RL", "RR")
                    for part in ("Roll", "Coil", "Halfshaft", "Rod", "Rally_blocks"))
    if not required <= names:
        raise ValueError("Incomplete No. 27 chassis")
    if (len(doc["nodes"]), len(doc["meshes"]), len(doc["materials"]), len(doc["images"])) != (425, 161, 43, 10):
        raise ValueError("Unexpected model layout")
    if any("uri" in ref for ref in doc["images"] + doc["buffers"]):
        raise ValueError("Expected fully embedded GLB")
    if {a["name"] for a in doc["animations"]} != {"OpenDoors", "OpenTailgate"}:
        raise ValueError("Unexpected animation")
    prims = [p for mesh in doc["meshes"] for p in mesh["primitives"]]
    triangles = sum(doc["accessors"][p["indices"]]["count"] for p in prims) // 3
    if len(prims) != 217 or triangles != 357035:
        raise ValueError(f"Unexpected topology: {len(prims)} primitives and {triangles} triangles")
    # Compare the workshop model's material assignments, vertex counts, index
    # counts and local bounds for all 217 primitives. Allow exporter rounding.
    layout = []
    for prim in prims:
        position = doc["accessors"][prim["attributes"]["POSITION"]]
        indices = doc["accessors"][prim["indices"]]
        bounds = [round(v * 1000) for v in position["min"] + position["max"]]
        layout.append([prim["material"], position["count"], indices["count"], *bounds])
    if sha256(json.dumps(layout).encode()).hexdigest() != "89bcc89f913ada4b9b60b0abd050b2430501aa9a3b0cdd24121df1c3fc8c3394":
        raise ValueError("Workshop part layout mismatch")
    maps = []
    for image in doc["images"]:
        view = doc["bufferViews"][image["bufferView"]]
        start = view.get("byteOffset", 0)
        maps.append(sha256(binary[start:start+view["byteLength"]]).digest())
    if sha256(b"".join(maps)).hexdigest() != "a86924e7418843492b3dcbbc6f4b41d046b9fd80c2df2bde4caaa457e1a36f17":
        raise ValueError("Workshop texture mismatch")


def build(donor, kit):
    truck = Trophy(mount(single_cab(donor), kit))
    truck.finishes()
    truck.shell()
    truck.markings()
    result = Rig(truck.compact()).assemble()
    verify_model(result)
    return result


if __name__ == "__main__":
    source, hardware, target = map(Path, sys.argv[1:])
    result = build(source.read_bytes(), hardware.read_bytes())
    with target.open("xb") as stream:
        stream.write(result)
    print("No. 27 runtime", len(result), sha256(result).hexdigest())
