import unittest
from test_build_coastal_plan_mesh import module, source

S=module('sector_bands','build-coastal-sector-bands.py')


class SectorBands(unittest.TestCase):
    def test_uniform_and_mixed_tiles(self):
        s=source([[(8,0),(8,20)]])
        result=S.build_sector_bands(s,5.)
        m=result['metrics'];self.assertEqual(m['sectorCount'],16)
        self.assertEqual(m['uniformSectors'],12);self.assertEqual(m['mixedSectors'],4)
        self.assertEqual(m['compactBands'],4)
        self.assertAlmostEqual(m['maxBoundaryDifferenceM'],0.)
        for t in result['tiles']:
            x0,z0,x1,z1=t['bounds'];x=(x0+x1)/2;z=(z0+z1)/2
            value=t['uniformSurface'] if t['uniformSurface'] else S.classify(t['bands'],x,z)
            self.assertEqual(value,'water' if x<8 else 'land')

    def test_collinear_source_events_compact(self):
        s=source([[(4,0),(5,4),(6,8),(7,12),(8,16),(9,20)]])
        result=S.build_sector_bands(s,20.)
        self.assertEqual(result['metrics']['compactBands'],1)
        self.assertEqual(result['metrics']['unmergedBands'],5)
        self.assertEqual(result['metrics']['maxBoundaryDifferenceM'],0.)

    def test_island_and_narrow_strand_not_elided(self):
        s=source([[(16,0),(16,20)],[(3,4),(7,7),(4,11),(1,7),(3,4)],[(10,0),(11,20)],[(10.008,0),(11.008,20)]])
        result=S.build_sector_bands(s,5.)
        self.assertGreater(result['metrics']['mixedSectors'],0)
        for t in result['tiles']:
            x0,z0,x1,z1=t['bounds']
            for i in range(1,8):
                for j in range(1,8):
                    x=x0+(x1-x0)*i/8;z=z0+(z1-z0)*j/8
                    expected=S.classify(s['bands'],x,z)
                    got=t['uniformSurface'] if t['uniformSurface'] else S.classify(t['bands'],x,z)
                    self.assertEqual(got,expected)
        self.assertLess(max(result['metrics']['landWaterAreaResidualM2'].values()),1e-8)

    def test_horizontal_event_and_cross_sector_slope(self):
        s=source([[(2,0),(12,10),(7,10),(10,20)]])
        result=S.build_sector_bands(s,5.)
        self.assertLess(result['metrics']['maxBoundaryDifferenceM'],1e-8)
        self.assertLess(max(result['metrics']['landWaterAreaResidualM2'].values()),1e-8)
        self.assertGreater(result['metrics']['boundaryEndpointAndMidpointChecks'],50)

    def test_pipeline_preserves_frame_and_no_y(self):
        s=source([[(8,0),(8,20)]])
        a=S.build_sector_bands(s);self.assertEqual(a,S.build_sector_bands(s))
        self.assertEqual(a['activation'],'inactive');self.assertEqual(a['frame'],s['frame'])
        self.assertIn('no heights',a['verticalStatus'])


if __name__=='__main__':unittest.main()
