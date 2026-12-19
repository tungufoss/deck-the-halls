import unittest
import numpy as np
from scipy.optimize import Bounds, LinearConstraint, milp
from scipy.sparse import coo_matrix
from deck_the_halls.lead_flow import LeadFlow


class LeadFlowTests(unittest.TestCase):
    def solve(self, budget, legs=None):
        vertices = {i: dict(id=i, x=x, y=y) for i, x, y in
                    [(69, -100, 1000), (1, 0, 1000), (2, 1000, 1000),
                     (3, 1000, 0), (4, 0, 0)]}
        edges = [dict(i=u, j=v, d=d, kind=k) for u, v, d, k in
                 [(69, 1, 100, 'socket-link'), (1, 2, 1000, 'rail'),
                  (2, 3, 1000, 'rail'), (3, 4, 1000, 'rail')]]
        lo, hi, integer, costs, rows, lows, highs = [], [], [], [], [], [], []
        def var(l=0, h=1, cost=0, integer=True):
            i=len(lo); lo.append(l); hi.append(h); integer_list.append(int(integer)); costs.append(cost); return i
        integer_list=integer
        def row(terms, l=0, h=0):
            rows.append(terms); lows.append(l); highs.append(h)
        def combine(*parts):
            out={}
            for part in parts:
                for k, v in part.items(): out[k]=out.get(k, 0)+v
            return out
        model=LeadFlow(edges, vertices, -100, 1000, 0, var, row, combine)
        # First LED starts halfway across the top rail. A floor shortcut
        # would be shorter than the route through vertices 1 and 2.
        for edge, u, v, length in (legs or [(3, 3, 4, 500), (1, 1, 2, 700)]):
            first, partial = var(1, 1), var(length, length, integer=False)
            model.branch([(edge, u, v)], edges, [first], [partial], [True], budget)
        model.penalise_splitter_slack(0.001)
        rr, cc, vv = [], [], []
        for i, terms in enumerate(rows):
            for j, value in terms.items(): rr.append(i); cc.append(j); vv.append(value)
        matrix=coo_matrix((vv,(rr,cc)),shape=(len(rows),len(lo))).tocsc()
        result=milp(np.asarray(costs),integrality=integer_list,bounds=Bounds(lo,hi),
                    constraints=LinearConstraint(matrix,lows,highs))
        return result, model

    def test_socket_arcs_are_outgoing_only(self):
        _, model = self.solve(3000)
        self.assertEqual([(u,v) for u,v,_ in model.arcs if u == 69], [(69,1)])
        self.assertFalse(any(v == 69 for _,v,_ in model.arcs))
    def test_vertex_detour_and_independent_slack(self):
        result, model=self.solve(3000)
        self.assertTrue(result.success)
        metrics=model.describe(result.x)
        self.assertAlmostEqual(metrics['powerSlackMm'], 0)
        self.assertAlmostEqual(metrics['branches'][0]['lengthMm'], 2600)
        self.assertAlmostEqual(metrics['branches'][1]['lengthMm'], 400)
        self.assertEqual([round(3000-b['lengthMm']) for b in metrics['branches']], [400,2600])

    def test_partial_start_requires_opposite_vertex(self):
        result, _=self.solve(900, [(1, 2, 1, 700)])
        self.assertEqual(result.status, 2)

    def test_shortcut_is_infeasible(self):
        result, _=self.solve(2500)
        self.assertEqual(result.status, 2)


if __name__ == '__main__': unittest.main()
