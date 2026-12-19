import unittest
import numpy as np
from corridor_grade import fall,profile

class GradeTests(unittest.TestCase):
 def test_easing(self):
  f=fall(np.arange(401)/2,10,180,20,.07)
  self.assertEqual(f[-1],10)
  self.assertLess(np.max(np.diff(f))/.5,.07)
  self.assertLess(f[1],.001)
  self.assertTrue(np.all(np.diff(f)>=0))
 def test_reject_steep(self):
  with self.assertRaises(ValueError):fall(0,20,80,20,.08)
 def test_overlap(self):
  with self.assertRaises(ValueError):profile([[0,0],[0,200]],0,0,-5,(130,130),15,.08,9)
 def test_curve(self):
  s,q,h,e=profile([[0,0],[12,100],[0,300],[0,500]],1,2,-7,(160,170),20,.08,9)
  np.testing.assert_allclose(h[[0,-1]],[1,2])
  np.testing.assert_allclose(np.linalg.norm(e[:,0]-e[:,1],axis=1),9)
  self.assertLessEqual(max(np.abs(np.diff(h)/np.diff(s))),.08)

if __name__=='__main__':unittest.main()
