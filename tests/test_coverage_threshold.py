import unittest
from deck_the_halls.coverage import threshold_mm, symmetry_pairs, MODEL_VERSION
from deck_the_halls.network import solve_network
from test_symmetry import instance


class ThresholdTests(unittest.TestCase):
    def test_strict_boundary(self):
        e=instance([1],[0])['edges'][0]
        self.assertEqual(threshold_mm(e,0,{}),334)
        self.assertEqual(threshold_mm(dict(e,d=2190),0,{}),731)
        self.assertEqual(threshold_mm(dict(e,d=999),0,{}),334)
        self.assertEqual(threshold_mm(e,0,{'coverageThresholds':{'J1':'1/2'}}),501)
        self.assertEqual(threshold_mm(e,0,{'edgeCoverageThresholds':{'0':'1/4'}}),251)

    def test_actual_and_credited_coverage_and_symmetry(self):
        for partial,credited,mismatch in ((333,1000,1),(334,2000,0)):
            with self.subTest(partial=partial):
                d=instance([1],[0])
                d['config']['branchLength']=(1000+partial)/1000
                # Explicit symmetry also works without window metadata.
                d['config']['symmetry']={'edgePairs':{'local':[[0,1]]}}
                d.update(warmupTimeLimit=5,warmColumns=[dict(owner=0,score=1,
                         walk=[[0,1,2,partial],[1,2,3,1000]])])
                result=solve_network(d)
                b=result['benchmark']; t=b['coverageMetrics']['J1']
                self.assertEqual(b['modelVersion'],MODEL_VERSION)
                self.assertEqual(t['actualMm'],1000+partial)
                self.assertEqual(t['creditedMm'],credited)
                self.assertEqual(b['symmetryMetrics']['local']['mismatches'],mismatch)
                self.assertEqual(b['warmupSolution']['coverageMetrics']['J1'],t)
                self.assertEqual(b['warmupSolution']['symmetryMetrics'],b['symmetryMetrics'])

    def test_reflected_matching(self):
        d=instance([1],[0]); d['config']['windows'][0]['width']=2
        pairs,_=symmetry_pairs(d['edges'],d['config'])
        self.assertEqual(pairs['local'],[(0,1)])
        self.assertEqual(pairs['type'],[])

if __name__=='__main__':unittest.main()
