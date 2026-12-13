import unittest
from unittest.mock import patch
from types import SimpleNamespace
from deck_the_halls.network import solve_network
from deck_the_halls.backends import solve_milp
from test_symmetry import instance

class WarmupTests(unittest.TestCase):
    def data(self):
        d=instance([1],[0])
        d.update(warmupTimeLimit=10, warmColumns=[dict(owner=0,score=1,
                 walk=[[0,1,2,500],[1,2,3,1000]])])
        return d
    def test_same_objective_and_retained(self):
        d=self.data()
        warm=solve_network(d)
        cold=solve_network(dict(d,warmupTimeLimit=0))
        self.assertTrue(warm['benchmark']['warmupFeasible'])
        self.assertAlmostEqual(warm['benchmark']['primaryObjective'],cold['benchmark']['primaryObjective'])
        self.assertAlmostEqual(warm['benchmark']['improvement'],0)
        self.assertEqual(warm['benchmark']['incumbentSource'],'heuristic')
    def test_timeout_preserves_feasible_warmup(self):
        count=0
        def fake(*args,**kwargs):
            nonlocal count
            count+=1
            if count==1:return solve_milp(*args,**kwargs)
            return SimpleNamespace(x=None,status=1,message='timeout',solver='HiGHS',solver_version=None,
                    interface_version=None,mip_dual_bound=None,mip_node_count=0)
        with patch('deck_the_halls.network.solve_milp',side_effect=fake):
            r=solve_network(self.data())
        self.assertEqual(r['benchmark']['incumbentSource'],'heuristic')
        self.assertIn('Time limit',r['benchmark']['status'])
        self.assertIsNone(r['benchmark']['finalGap'])
    def test_invalid_candidate_not_used(self):
        d=self.data()
        d['warmColumns'][0]['walk'][1][1]=999
        r=solve_network(d)
        self.assertFalse(r['benchmark']['warmupFeasible'])
        self.assertEqual(r['benchmark']['incumbentSource'],'direct')
if __name__=='__main__':unittest.main()
