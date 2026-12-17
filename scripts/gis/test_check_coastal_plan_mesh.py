import importlib.util
import pathlib
import unittest
spec=importlib.util.spec_from_file_location('mesh_gate',pathlib.Path(__file__).with_name('check-coastal-plan-mesh.py'))
gate=importlib.util.module_from_spec(spec)
spec.loader.exec_module(gate)

def fixture(split=5):
    f={'origin':[-117.163,32.716],'horizontalScale':.125,'verticalScale':.28}
    p={'kind':'coastal-plan-source','version':1,'frame':f,'domain':[0,0,10,10],
       'sourceSha256':{'coast':'fixture'},'metrics':{'unresolvedBands':0},
       'bands':[{'z0':0,'z1':10,'spans':[[0,5,0,5,'water'],[5,10,5,10,'land']]}]}
    m={'frame':f,'domain':p['domain'],'sourceSha256':p['sourceSha256'],'tiles':[{
       'verticesXZ':[[0,0],[0,10],[split,0],[split,10],[10,0],[10,10]],
       'faces':[{'indices':a,'surface':k} for a,k in [([0,1,2],'water'),([2,1,3],'water'),([2,3,4],'land'),([4,3,5],'land')]]}]}
    return p,m

class MeshTest(unittest.TestCase):
    def test_exact_horizontal(self):
        self.assertTrue(gate.audit_mesh(*fixture())['pass'])
    def test_shifted_coast(self):
        result=gate.audit_mesh(*fixture(4))
        self.assertFalse(result['pass'])
        self.assertAlmostEqual(result['maxAggregateRowDiscrepancyM']['excessLandM'],1)
    def test_submillimetre_reported(self):
        result=gate.audit_mesh(*fixture(4.9999))
        self.assertTrue(result['pass'])
        self.assertGreater(result['rowsAboveOneMicrometre'],0)
    def test_missing_water(self):
        p,m=fixture();m['tiles'][0]['faces']=m['tiles'][0]['faces'][2:]
        self.assertFalse(gate.audit_mesh(p,m)['pass'])
    def test_wrong_source(self):
        p,m=fixture();m['sourceSha256']={}
        with self.assertRaises(ValueError):gate.audit_mesh(p,m)

if __name__=='__main__':unittest.main()
