import importlib.util
import unittest
import numpy as np
from scipy.sparse import csr_matrix
from deck_the_halls.backends import solve_milp


def example(solver):
    # Mixed integer, ranged, equality and one-sided constraints.
    return solve_milp([1, 2, 0], [1, 0, 0], [0, 0, 0], [5, 5, 5],
                      csr_matrix([[1, 1, 0], [1, 0, 0], [0, 1, -1]]),
                      [2.5, 1, 0], [3.5, np.inf, 0], 10, solver)


class BackendTests(unittest.TestCase):
    def test_highs(self):
        result = example("highs")
        self.assertEqual(result.status, 0)
        self.assertAlmostEqual(result.fun, 3)
        self.assertAlmostEqual(result.mip_dual_bound, 3)
        self.assertEqual(result.solver, "HiGHS")

    @unittest.skipUnless(importlib.util.find_spec("gurobipy"), "gurobipy not installed")
    def test_gurobi(self):
        import gurobipy as gp
        try:
            result = example("gurobi")
        except gp.GurobiError as error:
            if error.errno == gp.GRB.Error.NO_LICENSE:
                self.skipTest("Gurobi licence unavailable")
            raise
        self.assertEqual(result.status, 0)
        self.assertAlmostEqual(result.fun, example("highs").fun)
        self.assertAlmostEqual(result.mip_dual_bound, 3)


if __name__ == "__main__":
    unittest.main()
