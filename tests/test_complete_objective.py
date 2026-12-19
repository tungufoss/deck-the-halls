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

    def test_unselected_windows_have_no_led_coverage(self):
        d=instance([1],[0])
        d['objectiveMode']='complete'
        d['edges'][0]['window']='A'
        d['edges'][1]['window']='B'
        d['config']['windows']=[{'name':'A','x':0},{'name':'B','x':1}]
        d['config']['coverageThresholds']={'default':'4/5'}
        d['config']['branchLength']=1.1
        for mode in ('complete','outer'):
            d['objectiveMode']=mode
            result=solve_network(d)['benchmark']
            for name in ('A','B'):
                lit=[e for e in result['edgeCoverage'] if d['edges'][e['index']]['window']==name]
                if any(e['actualMm'] for e in lit):
                    self.assertTrue(all(e['accepted'] for e in lit))

if __name__=='__main__':
    unittest.main()
