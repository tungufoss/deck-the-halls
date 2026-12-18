import unittest
from deck_the_halls.network import solve_network
from test_symmetry import instance

class CompleteObjectiveTests(unittest.TestCase):
    def test_only_window_count_is_optimised(self):
        d=instance([1],[0])
        d['objectiveMode']='complete'
        d['edges'][0]['window']='A'
        d['edges'][1]['window']='B'
        d['config']['windows']=[{'name':'A','x':0},{'name':'B','x':1}]
        d['config']['branchLength']=1.5
        b=solve_network(d)['benchmark']
        self.assertEqual(b['windowCount'],2)
        self.assertEqual(b['primaryObjective'],-2)
        self.assertTrue(b['windowCountProven'])
        self.assertEqual(b['windowCountBound'],2)

if __name__=='__main__':
    unittest.main()
