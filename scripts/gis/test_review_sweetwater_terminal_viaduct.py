import unittest
import numpy as np
from review_sweetwater_terminal_viaduct import TerminalViaduct,combine_independent_fill
class TerminalViaductTests(unittest.TestCase):
    def test_single_long_bridge_with_two_terminal_approaches(self):
        p=TerminalViaduct(900,205,495).validate_crossings([(222,250),(335,370),(410,470)],4)
        self.assertEqual(p.ground_ranges(),((0,205),(495,900)))
        self.assertEqual(p.bridge_ranges(),((205,495),))
    def test_no_intermediate_earthwork(self):
        p=TerminalViaduct(100,20,80)
        s=np.array([0,19,20,55,80,81,100])
        np.testing.assert_array_equal(p.screen_fill(np.zeros(7),np.ones(7)*8,s),[8,8,0,0,0,8,8])
    def test_crossing_outside_span_fails(self):
        with self.assertRaises(ValueError):TerminalViaduct(100,20,80).validate_crossings([(10,15)])
    def test_neighbor_hill_remains_separate_and_clear(self):
        h=np.array([0.,1.,1.,8.]);q=np.array([8.,9.,9.,10.])
        a,m=combine_independent_fill(h,[q],[1,0,0,0],[0,0,1,1],[0,0,8.,9.],4.)
        np.testing.assert_array_equal(a,[0,9,4,8]);self.assertEqual(m['baseClearanceConflictVertices'],1)
        self.assertEqual(m['protectedRaisedVertices'],0)
    def test_invalid_bounds(self):
        with self.assertRaises(ValueError):TerminalViaduct(100,0,80)
if __name__=='__main__':unittest.main()
