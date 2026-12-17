import importlib.util
import pathlib
import sys
import unittest


def module(name,filename):
    spec=importlib.util.spec_from_file_location(name,pathlib.Path(__file__).with_name(filename))
    m=importlib.util.module_from_spec(spec);sys.modules[name]=m;spec.loader.exec_module(m);return m

M=module('plan_mesh','build-coastal-plan-mesh.py')
G=module('geo_source','build-coastal-geography.py')


def source(lines,domain=(0,0,20,20)):
    bands,metrics=G.build_bands(lines,domain)
    return dict(version=1,kind='coastal-plan-source',activation='inactive',frameRevision=M.PIN,
                frame=dict(M.FRAME),sourceSha256={k:'0'*64 for k in ('frame','coast','bays','wetlands')},
                metrics=metrics,domain=domain,bands=bands)


class PlanMesh(unittest.TestCase):
    def test_sloped_crosses_all_sectors(self):
        s=source([[(4,0),(17,20)]])
        mesh=M.build_mesh(s,5.)
        metrics=mesh['metrics']; self.assertEqual(metrics['sectorCount'],16)
        self.assertGreater(metrics['pairedSectorEdges'],0)
        self.assertGreater(metrics['shorelineEdges'],0)
        self.assertAlmostEqual(metrics['meshAreaM2']['land'],190.)
        self.assertAlmostEqual(metrics['meshAreaM2']['water'],210.)
        self.assertEqual(metrics['openInteriorEdges'],0)
        for tile in mesh['tiles']:
            x,z=tile['sector']
            for p in tile['verticesXZ']:
                self.assertTrue(x*5<=p[0]<=(x+1)*5 and z*5<=p[1]<=(z+1)*5)
            for face in tile['faces']:
                a,b,c=[tile['verticesXZ'][i] for i in face['indices']]
                self.assertLess(M.cross(a,b,c),0.)

    def test_island_start_inside_band(self):
        s=source([[(15,0),(15,20)],[(3,4),(7,7),(4,11),(1,7),(3,4)]])
        mesh=M.build_mesh(s,5.)
        self.assertGreater(mesh['metrics']['shorelineEdges'],4)
        self.assertAlmostEqual(mesh['metrics']['meshAreaM2']['land'],121.)
        self.assertEqual(mesh['metrics']['openInteriorEdges'],0)

    def test_horizontal_shoreline_segment_and_sector_corner(self):
        s=source([[(5,0),(5,10),(12,10),(12,20)]])
        mesh=M.build_mesh(s,5.)
        self.assertAlmostEqual(mesh['metrics']['meshAreaM2']['water'],170.)
        self.assertAlmostEqual(mesh['metrics']['meshAreaM2']['land'],230.)
        self.assertEqual(mesh['metrics']['openInteriorEdges'],0)

    def test_narrow_strand_kept(self):
        s=source([[(16,0),(16,20)],[(5,0),(10,20)],[(5.008,0),(10.008,20)]])
        mesh=M.build_mesh(s,4.)
        self.assertAlmostEqual(mesh['metrics']['meshAreaM2']['land'],80.16,places=7)
        self.assertGreater(mesh['metrics']['pairedSectorEdges'],0)

    def test_negative_game_sectors(self):
        s=source([[(-13,-10),(-7,10)]],(-20,-10,20,10))
        mesh=M.build_mesh(s,5.)
        self.assertEqual(mesh['metrics']['sectorCount'],32)
        self.assertAlmostEqual(mesh['metrics']['meshAreaM2']['land'],600.)
        self.assertEqual(mesh['metrics']['openInteriorEdges'],0)

    def test_missing_bands_wrong_scale_or_source_hashes_rejected(self):
        s=source([[(4,0),(4,10),(7,20)]])
        s['bands'].pop(0)
        with self.assertRaisesRegex(ValueError,'band'):M.build_mesh(s)
        s=source([[(4,0),(7,20)]])
        s['frame']['horizontalScale']=.2
        with self.assertRaisesRegex(ValueError,'frame'):M.build_mesh(s)
        s=source([[(4,0),(7,20)]])
        s['sourceSha256'].pop('coast')
        with self.assertRaisesRegex(ValueError,'receipt'):M.build_mesh(s)

    def test_partition_gap_rejected(self):
        s=source([[(4,0),(7,20)]])
        s['bands'][0]['spans'][1][0]+=1
        with self.assertRaisesRegex(ValueError,'Nonpartitioned'):M.build_mesh(s)

    def test_source_output_deterministic_no_vertical(self):
        s=source([[(4,0),(7,20)]])
        a=M.build_mesh(s,5.);b=M.build_mesh(s,5.)
        self.assertEqual(a,b);self.assertEqual(a['activation'],'inactive')
        self.assertEqual(a['frame'],M.FRAME)
        self.assertTrue(all(len(p)==2 for t in a['tiles'] for p in t['verticesXZ']))


if __name__=='__main__':unittest.main()
