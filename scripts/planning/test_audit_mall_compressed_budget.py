import copy
import json
import struct
import unittest

from audit_mall_compressed_budget import EXT, INST, glb_census


def fixture():
    return {
        'buffers': [{'byteLength': 16}, {'byteLength': 24,
                     'extensions': {EXT: {'fallback': True}}}],
        'bufferViews': [
            {'buffer': 1, 'byteOffset': offset, 'byteLength': 12,
             'extensions': {EXT: {'buffer': 0, 'byteOffset': i*8,
                 'byteLength': 8, 'count': 3, 'byteStride': 4, 'mode': 'ATTRIBUTES'}}}
            for i, offset in enumerate((0, 12))],
        'accessors': [{'count': 3}, {'count': 3}],
        'nodes': [{'mesh': 0}, {'mesh': 1, 'extensions': {
            INST: {'attributes': {'TRANSLATION': 0, 'SCALE': 1}}}}],
        'images': [{'uri': '/models/world/shopping-mall/example.jpg'}],
    }


def pack(doc):
    raw = json.dumps(doc).encode()
    raw += b' ' * (-len(raw) % 4)
    binary = bytes(16)  # metadata test only, deliberately not a decodable meshopt stream
    return (struct.pack('<4sIIII', b'glTF', 2, 28+len(raw)+len(binary), len(raw), 0x4e4f534a)
            + raw + struct.pack('<II', len(binary), 0x004e4942) + binary)


class CompressedBudgetTest(unittest.TestCase):
    def test_counts(self):
        r = glb_census(pack(fixture()))
        self.assertEqual((r['compressedViewBytes'], r['decodedViewBytes']), (16, 24))
        self.assertEqual((r['meshNodes'], r['gpuInstances'], r['instances']), (2, 3, 4))
        self.assertEqual(r['images'], ['/models/world/shopping-mall/example.jpg'])

    def test_invalid_views(self):
        for patch, message in [({'count': 0}, 'invalid meshopt view'),
                               ({'byteOffset': 999}, 'range outside buffer'),
                               ({'byteOffset': 0}, 'overlapping views'),
                               ({'filter': 'OCTAHEDRAL'}, 'unreviewed meshopt filter'),
                               ({'count': 2}, 'decoded view length')]:
            with self.subTest(patch=patch):
                doc = copy.deepcopy(fixture())
                doc['bufferViews'][1]['extensions'][EXT].update(patch)
                with self.assertRaisesRegex(ValueError, message):
                    glb_census(pack(doc))

    def test_inconsistent_instances(self):
        doc = fixture()
        doc['accessors'][1]['count'] = 4
        with self.assertRaisesRegex(ValueError, 'inconsistent instance accessors'):
            glb_census(pack(doc))


if __name__ == '__main__':
    unittest.main()
