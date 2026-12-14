import unittest
from deck_the_halls.network import solve_network, ordered_trail

class NetworkTests(unittest.TestCase):
    def test_disconnected_cycle_rejected(self):
        with self.assertRaises(ValueError):
            ordered_trail([1,1,1], 1, 2, [(0,1,2),(1,3,4),(2,4,3)])

    def test_exact_partial_and_terminal(self):
        vs=[{'id':i+1,'x':i*1000,'y':0} for i in range(3)]
        edges=[dict(i=a['id'],j=b['id'],**{'from':a,'to':b},d=1000,
                    window='W',set=1,preferred=False,kind='outer rail',label='Bottom rail')
               for a,b in zip(vs,vs[1:])]
        data=dict(edges=edges,scenario=dict(outlets=[0],branches=[1],requireOuter=False),
                  config=dict(branchLength=1.5,floorY=0,powerLead=0,branchLead=.5,
                              outlets=[dict(x=0)],curtain=dict(window='G5'),windows=[dict(name='W',x=0)]),
                  weights=dict(connection=.05,repeat=.35,sash=25,outer=10,preferred=4,fixed=1),
                  timeLimit=10)
        result=solve_network(data)
        walk=result['routes'][0]['walk']
        self.assertEqual(walk,[[0,1,2,500],[1,2,3,1000]])
        self.assertEqual(result['controllers'],[0])

if __name__=='__main__': unittest.main()
