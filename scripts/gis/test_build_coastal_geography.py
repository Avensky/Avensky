import importlib.util
import pathlib
import sys
import unittest

SPEC=importlib.util.spec_from_file_location('coastal',pathlib.Path(__file__).with_name('build-coastal-geography.py'))
coast=importlib.util.module_from_spec(SPEC)
sys.modules[SPEC.name]=coast
SPEC.loader.exec_module(coast)

class CoastalTest(unittest.TestCase):
    domain=(-10.,0.,10.,10.)

    def fixture(self,lines):
        bands,metrics=coast.build_bands(lines,self.domain)
        self.assertEqual(metrics['unresolvedBands'],0)
        self.assertLess(metrics['partitionErrorM2'],1e-8)
        self.assertEqual(coast.independently_validate_rows(lines,bands,self.domain)['independentRows'],20)
        return {'bands':bands,'domain':self.domain,'horizontalEdges':coast.horizontal_source_edges(lines,self.domain),
                'wetlands':[],'bayLabels':[]},metrics

    def test_exact_sloped_mainland(self):
        c,m=self.fixture([[(0,0),(2,10)]])
        self.assertAlmostEqual(m['landAreaM2'],90.)
        self.assertEqual(coast.classify_plan(c,.9,5)['surface'],'water')
        self.assertEqual(coast.classify_plan(c,1,5)['surface'],'shoreline')
        self.assertEqual(coast.classify_plan(c,1.1,5)['surface'],'land')

    def test_island_branches_and_horizontal_boundary(self):
        island=[(-6,2),(-4,2),(-4,8),(-6,8),(-6,2)]
        c,m=self.fixture([[(1,0),(1,10)],island])
        self.assertEqual(m['maxDistinctCrossings'],3)
        self.assertEqual(coast.classify_plan(c,-5,5)['surface'],'land')
        self.assertEqual(coast.classify_plan(c,-3,5)['surface'],'water')
        self.assertEqual(coast.classify_plan(c,-5,8)['surface'],'shoreline')

    def test_invalid_parity_fails_closed(self):
        with self.assertRaisesRegex(ValueError,'parity'):
            coast.build_bands([[(0,0),(0,5)]],self.domain)

    def test_duplicate_source_fails_closed(self):
        with self.assertRaisesRegex(ValueError,'duplicate'):
            coast.build_bands([[(0,0),(0,10)],[(0,0),(0,10)]],self.domain)

    def test_intersecting_edges_fails_closed(self):
        with self.assertRaisesRegex(ValueError,'ambiguous|cross'):
            coast.build_bands([[(0,0),(0,10)],[(-3,0),(3,10)],[(3,0),(-3,10)]],self.domain)

    def test_wetland_hole_and_boundary(self):
        c,_=self.fixture([[(0,0),(0,10)]])
        c['wetlands']=[{'sourceId':'wet','class':'Marsh','code':'E2EM',
            'bounds':[1,1,9,9],'rings':[
                [(1,1),(9,1),(9,9),(1,9),(1,1)],
                [(3,3),(7,3),(7,7),(3,7),(3,3)]]}]
        self.assertTrue(coast.classify_plan(c,2,2)['noBuildingPlacement'])
        self.assertFalse(coast.classify_plan(c,5,5)['noBuildingPlacement'])
        self.assertTrue(coast.classify_plan(c,3,5)['noBuildingPlacement'])
        self.assertTrue(coast.classify_plan(c,-5,5)['noBuildingPlacement'])
        self.assertTrue(coast.classify_plan(c,11,5)['noBuildingPlacement'])
        self.assertEqual(coast.classify_plan(c,11,5)['surface'],'unknown')

    def test_bay_label_does_not_overwrite_land(self):
        c,_=self.fixture([[(0,0),(0,10)]])
        c['bayLabels']=[{'name':'Bay','bounds':[-5,1,5,9],
          'rings':[[(-5,1),(5,1),(5,9),(-5,9),(-5,1)]]}]
        self.assertEqual(coast.classify_plan(c,3,3)['bayLabels'],['Bay'])
        self.assertEqual(coast.classify_plan(c,3,3)['surface'],'land')

if __name__=='__main__': unittest.main()
