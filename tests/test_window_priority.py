import unittest
from deck_the_halls.network import solve_network
from test_symmetry import instance

class WindowPriorityTests(unittest.TestCase):
    def test_count_priority_over_edge_length(self):
        d=instance([1],[0])
        d['objectiveMode']='complete'
        # The first edge is its own window; the second part is a long
        # incomplete window. Count must take priority over credit.
        d['edges'][0]['window']='A'
        d['edges'][1]['window']='B'
        d['config']['windows']=[{'name':'A','x':0},{'name':'B','x':1}]
        d['config']['branchLength']=1.5
        r=solve_network(d)['benchmark']
        self.assertEqual(r['windowCount'],2)
        self.assertTrue(r['windowCountProven'])
        self.assertEqual(r['windowCountBound'],2)
        self.assertEqual(r['windowCoverage'],{'A':True,'B':True})

    def test_optional_gate_is_local(self):
        d=instance([1],[0])
        d['objectiveMode']='complete'
        d['edges'][0]['window']='A'
        d['edges'][1].update(window='A',set=3)
        # Add a physically disconnected outer edge in B. A can still
        # have internal lighting although B is impossible to satisfy.
        a={'id':4,'x':10000,'y':0};b={'id':5,'x':11000,'y':0}
        d['edges'].append(dict(d['edges'][0],i=4,j=5,window='B',**{'from':a,'to':b}))
        d['config']['windows']=[{'name':'A','x':0},{'name':'B','x':10}]
        r=solve_network(d)['benchmark']
        self.assertEqual(r['windowCount'],1)
        self.assertTrue(r['windowCountProven'])
        self.assertTrue(r['windowCoverage']['A'])
        self.assertFalse(r['windowCoverage']['B'])
        # The complete-window objective leaves optional lighting unpriced.
