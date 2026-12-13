"""Solver adapters for the same sparse minimisation MILP."""
from types import SimpleNamespace
import numpy as np
import scipy
from scipy.optimize import Bounds, LinearConstraint, milp


def solve_milp(costs, integrality, lower, upper, matrix, row_lower, row_upper,
               time_limit, solver="highs"):
    costs = np.asarray(costs, dtype=float)
    integrality = np.asarray(integrality)
    lower, upper = np.asarray(lower), np.asarray(upper)
    row_lower, row_upper = np.asarray(row_lower), np.asarray(row_upper)
    if solver == "highs":
        result = milp(costs, integrality=integrality, bounds=Bounds(lower, upper),
                      constraints=LinearConstraint(matrix, row_lower, row_upper),
                      options={"time_limit": time_limit, "mip_rel_gap": 0.0})
        result.solver = "HiGHS"
        result.interface_version = scipy.__version__
        try:
            from scipy.optimize._highspy import _core
            result.solver_version = ".".join(str(getattr(_core, "HIGHS_VERSION_" + p))
                                             for p in ("MAJOR", "MINOR", "PATCH"))
        except (ImportError, AttributeError):
            result.solver_version = None
        return result
    if solver != "gurobi":
        raise ValueError(f"Unknown solver: {solver}")
    try:
        import gurobipy as gp
    except ImportError as exc:
        raise RuntimeError("Gurobi requires gurobipy: pip install -e '.[gurobi]'") from exc
    with gp.Env(empty=True) as env:
        env.setParam("OutputFlag", 0)
        env.start()
        with gp.Model(env=env) as model:
            model.Params.TimeLimit = time_limit
            model.Params.MIPGap = 0
            model.Params.MIPGapAbs = 0
            x = model.addMVar(len(costs), lb=lower, ub=upper,
                              vtype=np.where(integrality, gp.GRB.INTEGER, gp.GRB.CONTINUOUS))
            model.setObjective(costs @ x, gp.GRB.MINIMIZE)
            matrix = matrix.tocsr()
            eq = np.isfinite(row_lower) & (row_lower == row_upper)
            ge = np.isfinite(row_lower) & ~eq
            le = np.isfinite(row_upper) & ~eq
            for mask, sense, rhs in ((eq, "=", row_lower), (ge, ">", row_lower),
                                     (le, "<", row_upper)):
                if mask.any():
                    model.addMConstr(matrix[mask], x, sense, rhs[mask])
            model.optimize()
            status = {gp.GRB.OPTIMAL: 0, gp.GRB.TIME_LIMIT: 1,
                      gp.GRB.INFEASIBLE: 2, gp.GRB.UNBOUNDED: 3}.get(model.Status, 4)
            incumbent = model.SolCount > 0
            return SimpleNamespace(
                x=x.X.copy() if incumbent else None,
                fun=float(model.ObjVal) if incumbent else None,
                mip_gap=float(model.MIPGap) if incumbent else None,
                mip_dual_bound=float(model.ObjBound), mip_node_count=int(model.NodeCount),
                status=status, message=f"Gurobi status {model.Status}",
                solver="Gurobi", solver_version=".".join(map(str, gp.gurobi.version())),
                interface_version=None)
