"""Solver adapters for the same sparse minimisation MILP."""
from types import SimpleNamespace
import os
import numpy as np
import scipy
from scipy.optimize import Bounds, LinearConstraint, milp


def solve_milp(costs, integrality, lower, upper, matrix, row_lower, row_upper,
               time_limit, solver="highs", start=None, callback=None):
    seed=int(os.environ.get("SOLVER_RANDOM_SEED","0"))
    if not 0<=seed<=2000000000: raise ValueError("Invalid solver seed")
    costs = np.asarray(costs, dtype=float)
    integrality = np.asarray(integrality)
    lower, upper = np.asarray(lower), np.asarray(upper)
    row_lower, row_upper = np.asarray(row_lower), np.asarray(row_upper)
    if solver == "highs":
        try:
            import highspy
        except ImportError:
            highspy = None
        if highspy is not None:
            return native_highs(highspy,costs,integrality,lower,upper,matrix,
                                row_lower,row_upper,time_limit,start,seed,callback)

        result = milp(costs, integrality=integrality, bounds=Bounds(lower, upper),
                      constraints=LinearConstraint(matrix, row_lower, row_upper),
                      options={"time_limit": time_limit, "mip_rel_gap": 0.0, **({"random_seed":seed} if "SOLVER_RANDOM_SEED" in os.environ else {})})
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
            model.Params.Seed = seed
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
            if start is not None:
                x.Start = np.asarray(start, dtype=float)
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


def native_highs(hp,costs,integrality,lower,upper,matrix,row_lower,row_upper,time_limit,start,seed=0,callback=None):
    """Use native HiGHS when installed, including a complete MIP start."""
    h=hp.Highs()
    h.setOptionValue("output_flag",False)
    h.setOptionValue("random_seed",seed)
    if os.environ.get("HIGHS_THREADS"):
        h.setOptionValue("threads",int(os.environ["HIGHS_THREADS"]))
    h.setOptionValue("time_limit",float(time_limit))
    h.setOptionValue("mip_rel_gap",0.0)
    h.setOptionValue("mip_abs_gap",0.0)
    A=matrix.tocsc()
    lp=hp.HighsLp()
    lp.num_col_,lp.num_row_=A.shape[1],A.shape[0]
    lp.col_cost_,lp.col_lower_,lp.col_upper_=costs,lower,upper
    lp.row_lower_,lp.row_upper_=row_lower,row_upper
    lp.integrality_=[hp.HighsVarType.kInteger if i else hp.HighsVarType.kContinuous for i in integrality]
    lp.a_matrix_.format_=hp.MatrixFormat.kColwise
    lp.a_matrix_.start_,lp.a_matrix_.index_,lp.a_matrix_.value_=A.indptr,A.indices,A.data
    if h.passModel(lp)==hp.HighsStatus.kError:raise RuntimeError("HiGHS rejected model")
    if start is not None:
        if h.setSolution(len(costs),np.arange(len(costs),dtype=np.int32),np.asarray(start,dtype=float))==hp.HighsStatus.kError:
            raise RuntimeError("HiGHS rejected MIP start")
    if callback is not None and hasattr(h,"cbMipImprovingSolution"):
        def improved(e):
            out=e.data_out
            callback(np.asarray(out.mip_solution),float(out.mip_dual_bound))
        h.cbMipImprovingSolution.subscribe(improved)
    h.run()
    status=h.getModelStatus()
    info=h.getInfo(); sol=h.getSolution()
    feasible=sol.value_valid and info.primal_solution_status==2
    return SimpleNamespace(x=np.asarray(sol.col_value) if feasible else None,
        fun=float(info.objective_function_value) if feasible else None,
        mip_gap=float(info.mip_gap) if feasible else None,mip_dual_bound=float(info.mip_dual_bound),
        mip_node_count=int(info.mip_node_count),
        status={hp.HighsModelStatus.kOptimal:0,hp.HighsModelStatus.kTimeLimit:1,
                hp.HighsModelStatus.kInfeasible:2,hp.HighsModelStatus.kUnbounded:3}.get(status,4),
        message=h.modelStatusToString(status),solver="HiGHS",solver_version=h.version(),
        interface_version="highspy")
