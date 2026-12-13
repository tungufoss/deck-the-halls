import unittest
from deck_the_halls.network import solve_network, interchangeable_controller_groups


def instance(branches, outlets):
    vs = [{'id':i+1,'x':i*1000,'y':0} for i in range(3)]
    edges = [dict(i=a['id'],j=b['id'],**{'from':a,'to':b},d=1000,
                  window='W',set=1,preferred=False,kind='outer rail',label='Bottom rail')
             for a,b in zip(vs,vs[1:])]
    return dict(edges=edges, scenario=dict(outlets=outlets,branches=branches,requireOuter=False),
                config=dict(branchLength=1.5,floorY=0,powerLead=1,branchLead=1,
                            outlets=[dict(x=1,receptacles=2)],curtain=dict(window='G5'),
                            windows=[dict(name='W',x=0)]),
                weights=dict(connection=.05,repeat=.35,sash=25,outer=10,preferred=4,fixed=1),
                timeLimit=10)


def first_index(route, edges):
    e,u,_,_ = route['walk'][0]
    return 2*e + int(u != edges[e]['i'])


class SymmetryTests(unittest.TestCase):
    def compare(self, data):
        regular = solve_network(dict(data,symmetryBreaking=False))
        ordered = solve_network(data)
        self.assertEqual(regular['benchmark']['status'], 'Optimal in direct formulation')
        self.assertEqual(ordered['benchmark']['status'], 'Optimal in direct formulation')
        self.assertAlmostEqual(regular['benchmark']['primaryObjective'],
                               ordered['benchmark']['primaryObjective'])
        return ordered

    def test_branches(self):
        data = instance([2],[0])
        result = self.compare(data)
        self.assertEqual(result['benchmark']['branchOrderingRows'],1)
        self.assertEqual(result['benchmark']['controllerOrderingRows'],0)
        starts = [first_index(r,data['edges']) for r in result['routes']]
        self.assertEqual(starts,sorted(starts))

    def test_controllers(self):
        data = instance([1,1],[0,0])
        result = self.compare(data)
        self.assertEqual(result['benchmark']['controllerOrderingRows'],1)
        keys = [(c,first_index(r,data['edges'])) for c,r in zip(result['controllers'],result['routes'])]
        self.assertEqual(keys,sorted(keys))

    def test_only_equivalent_controllers(self):
        scenario = dict(outlets=[0,0,1,0,0],branches=[1,1,1,2,1],dedicatedG5Owner=4)
        self.assertEqual(interchangeable_controller_groups(scenario,[[True]]*5),[[0,1]])
        self.assertEqual(interchangeable_controller_groups(scenario,[[True],[False],[True],[True],[True]]),[])
        # Scenario D's two additional identical controllers.
        self.assertEqual(interchangeable_controller_groups(
            dict(outlets=[0,1,2,2],branches=[2,2,1,1]),[[True]]*4),[[2,3]])

if __name__ == '__main__':
    unittest.main()
