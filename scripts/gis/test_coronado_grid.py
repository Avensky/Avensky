"""Offline regression checks for 9th, the paired 7th intersections and the island grid."""
import json
from pathlib import Path
import runpy
import unittest

GIS = Path(__file__).resolve().parent
GRID = GIS.parents[1] / 'frontend/src/worldBuilder/roads/coronadoStreetGrid.json'
COUNTY = runpy.run_path(str(GIS / 'coronado-county-evidence.py'))


class CoronadoGrid(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.data = json.loads(GRID.read_text())
        cls.edges = {r['tlid']:r for r in cls.data['roads']}
        cls.nodes = {n['id']:n for n in cls.data['nodes']}

    def test_exact_source_endpoints_and_incidence(self):
        self.assertEqual(len(self.edges), len(self.data['roads']))
        self.assertEqual(len(self.nodes), len(self.data['nodes']))
        actual = {node:set() for node in self.nodes}
        for rid,e in self.edges.items():
            self.assertGreaterEqual(len(e['points']),2)
            for node,point in ((e['from'], e['points'][0]),(e['to'], e['points'][-1])):
                self.assertEqual(point,self.nodes[node]['point'])
                actual[node].add(rid)
        self.assertEqual(actual, {n:set(v['roads']) for n,v in self.nodes.items()})

    def test_dual_7th_and_9th(self):
        def next_node(rid, node):
            e = self.edges[rid]
            self.assertEqual(e['from'],node)
            return e['to']
        node = 5346547
        for rid in self.data['toNinth']:
            node = next_node(rid,node)
        self.assertEqual(node,5248427)
        self.assertIn(636005344,self.nodes[423354153]['roads'])
        for key in [5248316,5248150,423354162]:
            self.assertIn('7th St', [self.edges[i]['name'] for i in self.nodes[key]['roads']])
        self.assertEqual(next_node(195704545,5248150),5248316)
        self.assertEqual(next_node(636005355,423354162),5248150)

    def test_fail_closed_topology(self):
        # Near the Cays the northbound surveyed chain stops, even though the
        # next digitized line overlaps its geographic extent.
        self.assertEqual(self.nodes[423354204]['roads'],[636005456])
        self.assertEqual(set(self.nodes[423354168]['roads']),{636005374,636468050})
        for rid in [195709843,195709847,195667533]:
            self.assertEqual(self.edges[rid]['structure'],'crossing-review')
        self.assertNotIn(195345025,self.edges)  # Bridge deck is a separate asset.
        self.assertNotIn(195753093,self.edges)

    def test_district_scope_and_evidence(self):
        by_region = {k:[e for e in self.edges.values() if e['region']==k] for k in ['village','strand']}
        self.assertEqual([len(by_region['village']),len(by_region['strand'])],[672,104])
        self.assertEqual(len(self.nodes),550)
        self.assertTrue({'1st St','10th St','Orange Ave','Glorietta Blvd','Ocean Blvd','Park Pl'} <=
                        {e['name'] for e in by_region['village']})
        records = self.data['county']['countyRows']
        for e in self.edges.values():
            proofs = e.get('county',{}).get('segments',[])
            self.assertTrue(all(str(abs(n)) in records for n in proofs))
            if e['access'] == 'dedicated-inventory':
                self.assertTrue(proofs)
                self.assertTrue(all(records[str(abs(n))][0] == 'D' for n in proofs))
        self.assertEqual(self.edges[195709844]['access'],'private-or-restricted')
        self.assertEqual(self.edges[195345002]['access'],'classification-review')

    def test_county_match_requires_name_heading_and_unique_line(self):
        road = {'name':'7th St','corridorRole':'approach','points':[[0,0],[16,0]]}
        # (name, county id, start, unit tangent, length)
        east = ('7TH ST',17,0,2,1,0,16)
        cells = {(0,0):[east]}
        self.assertEqual(COUNTY['match'](road,cells),[[17],2])
        self.assertIsNone(COUNTY['match'](road,{(0,0):[east,('7TH ST',19,16,-2,-1,0,16)]}))
        self.assertIsNone(COUNTY['match'](road,{(0,0):[('7TH ST',19,8,-10,0,1,36)]}))
        self.assertIsNone(COUNTY['match'](road,{(0,0):[('9TH ST',17,0,2,1,0,16)]}))


if __name__ == '__main__':
    unittest.main()
