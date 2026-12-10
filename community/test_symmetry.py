import unittest
from symmetry import wall_planes, symmetry_metrics
class WallSymmetryTest(unittest.TestCase):
    def test_corner_separates_matching_edges(self):
        d={'vertices':[{'id':i,'x':x,'y':y} for i,x,y in [('a',0,0),('b',0,1),('c',1,0),('d',1,1),('e',2,0),('f',2,1),('g',3,0),('h',3,1)]],
           'segments':[{'id':i,'from':a,'to':b,'length':1,'target':'required'} for i,a,b in [('e1','a','b'),('e2','c','d'),('e3','e','f'),('e4','g','h')]],'corners':[1.5]}
        self.assertEqual([set(w) for w in wall_planes(d)],[{'e1','e2'},{'e3','e4'}])
        layout={'passes':[{'segment':i,'start':0,'end':1} for i in ['e1','e2']]}
        self.assertEqual([m['mismatch_m'] for m in symmetry_metrics(d,layout)],[0,0])
        layout['passes'].pop()
        self.assertEqual([m['mismatch_m'] for m in symmetry_metrics(d,layout)],[1,0])

    def test_type_symmetry_can_compare_across_walls(self):
        from symmetry import type_symmetry_metrics
        d={'vertices':[{'id':i,'x':x,'y':y} for i,x,y in [('a',0,0),('b',0,1),('c',3,0),('d',3,1)]],
           'segments':[{'id':i,'from':a,'to':b,'length':1,'target':'optional'} for i,a,b in [('e1','a','b'),('e2','c','d')]],
           'corners':[2], 'routingPreferences':{'typeSymmetryGroups':[[[0,1],[3,4]]]}}
        layout={'passes':[{'segment':'e1','start':0,'end':.5},{'segment':'e2','start':0,'end':.5}]}
        self.assertEqual(type_symmetry_metrics(d,layout)[0]['mismatch_m'],0)
        layout['passes'][1].update(start=.5,end=1)
        self.assertEqual(type_symmetry_metrics(d,layout)[0]['mismatch_m'],1)
