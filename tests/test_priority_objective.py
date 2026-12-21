import unittest
from test_symmetry import instance
from deck_the_halls.network import solve_network


class PriorityObjectiveTest(unittest.TestCase):
    def test_priority_objective_with_ordered_strands(self):
        data=instance([2],[0])
        data['objectiveMode']='priorities'
        data['config']['coverageThresholds']={'default':'1/5'}
        data['weights'].update(sash=0,sashReward=0.05,connection=0)
        result=solve_network(data)
        self.assertEqual(result['benchmark']['status'],'Optimal in direct formulation')
        self.assertTrue(result['benchmark']['symmetryBreaking'])
        self.assertEqual(result['benchmark']['branchOrderingRows'],1)


if __name__=='__main__':
    unittest.main()
