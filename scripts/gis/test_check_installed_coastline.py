import importlib.util
import pathlib
import unittest

spec=importlib.util.spec_from_file_location('coast_gate',pathlib.Path(__file__).with_name('check-installed-coastline.py'))
gate=importlib.util.module_from_spec(spec)
spec.loader.exec_module(gate)
FRAME={'origin':[-117.163,32.716],'horizontalScale':.125,'verticalScale':.28}


def plan(spans=None):
    return {'kind':'coastal-plan-source','version':1,'frame':FRAME,'domain':[0,0,10,10],
            'metrics':{'unresolvedBands':0},'bands':[{'z0':0,'z1':10,'spans':spans or [[0,5,0,5,'water'],[5,10,5,10,'land']]}]}


def grid(xs,ys,zs=(0,10),id='binational-land-fixture',surface='grass'):
    return {'id':id,'solid':True,'position':[0,0,0],'size':[1,1,1],'yaw':0,
            'terrain':{'surface':surface,'columns':len(xs),'points':[[x,y,z] for z in zs for x,y in zip(xs,ys)]}}


def world(*objects):
    return {'authored_layout':{'objects':objects}}


class CoastGate(unittest.TestCase):
    def test_exact(self):
        result=gate.audit(plan(),world(grid([0,5,10],[-1,0,1])))
        self.assertTrue(result['pass_'])
        self.assertEqual(result['maxUnauthorizedDryingM'],0)
        self.assertEqual(result['maxUnauthorizedFloodingM'],0)

    def test_shifted_strand(self):
        result=gate.audit(plan(),world(grid([0,3,10],[-1,0,1])))
        self.assertFalse(result['pass_'])
        self.assertAlmostEqual(result['maxUnauthorizedDryingM'],2)

    def test_river_cut_not_fill(self):
        mask={'kind':'approved-freshwater-river-exception','frame':FRAME,'approvalReference':'test fixture',
              'polygons':[[[[5,0],[7,0],[7,10],[5,10],[5,0]]]]}
        flooded=world(grid([0,7,10],[-1,0,1]))
        self.assertFalse(gate.audit(plan(),flooded)['pass_'])
        self.assertTrue(gate.audit(plan(),flooded,mask)['pass_'])
        self.assertAlmostEqual(gate.audit(plan(),flooded,mask)['maxPermittedRiverCutM'],2)
        self.assertFalse(gate.audit(plan(),world(grid([0,3,10],[-1,0,1])),mask)['pass_'])

    def test_missing_bed_is_not_water(self):
        result=gate.audit(plan(),world(grid([5,10],[0,1])))
        self.assertFalse(result['pass_'])
        self.assertAlmostEqual(result['maxMissingBedWidthM'],5)

    def test_island_and_narrow_channel(self):
        src=plan([[0,2,0,2,'water'],[2,3,2,3,'land'],[3,4,3,4,'water'],[4,10,4,10,'land']])
        match=grid([0,2,2.5,3,3.5,4,10],[-1,0,1,0,-1,0,1])
        self.assertTrue(gate.audit(src,world(match))['pass_'])
        self.assertFalse(gate.audit(src,world(grid([0,2,2.5,10],[-1,0,1,1])))['pass_'])

    def test_road_deck_does_not_fill_water(self):
        deck=grid([0,5],[5,5],id='south-bay-coast-deck',surface='firm')
        self.assertTrue(gate.audit(plan(),world(grid([0,5,10],[-1,0,1]),deck))['pass_'])

    def test_source_band_validation(self):
        p=plan();p['bands'][0]['spans'][1][0]=6
        with self.assertRaises(ValueError): gate.audit(p,world(grid([0,5,10],[-1,0,1])))

    def test_river_hole(self):
        mask={'kind':'approved-freshwater-river-exception','frame':FRAME,'approvalReference':'test fixture',
              'polygons':[[[[5,0],[7,0],[7,10],[5,10],[5,0]],[[5.5,3],[6.5,3],[6.5,7],[5.5,7],[5.5,3]]]]}
        result=gate.audit(plan(),world(grid([0,7,10],[-1,0,1])),mask)
        self.assertFalse(result['pass_'])
        self.assertAlmostEqual(result['maxUnauthorizedFloodingM'],1)

    def test_mud_ground_remains_natural(self):
        self.assertTrue(gate.audit(plan(),world(grid([0,5,10],[-1,0,1],surface='mud')))['pass_'])

if __name__=='__main__': unittest.main()
