"""Command-line interface for the restricted master and existing route generator."""
import argparse
import json
import os
from pathlib import Path
import subprocess
import sys

def main():
    parser = argparse.ArgumentParser(prog="deck-the-halls")
    sub = parser.add_subparsers(dest="command", required=True)
    master = sub.add_parser("master", help="Solve a generated candidate model")
    master.add_argument("input", type=Path)
    master.add_argument("--output", type=Path)
    solve = sub.add_parser("solve", help="Generate routes and solve from a repository checkout")
    solve.add_argument("--root", type=Path, default=Path.cwd())
    solve.add_argument("--scenario", choices=list("ABCDEF"))
    solve.add_argument("--all", action="store_true")
    method = solve.add_mutually_exclusive_group()
    method.add_argument("--network", action="store_true", help="Direct arc MILP with candidate warm-up (default)")
    method.add_argument("--candidate-only", action="store_true", help="Historical standalone restricted master")
    solve.add_argument("--solver", choices=["highs", "gurobi"], default="highs")
    solve.add_argument("--no-symmetry-breaking", action="store_true", help="Disable direct MILP label-ordering rows for benchmarking")
    solve.add_argument("--cold-start", action="store_true", help="Skip the candidate warm-up for comparison")
    dashboard = sub.add_parser("dashboard", help="Local HiGHS dashboard")
    dashboard.add_argument("--root",type=Path,default=Path.cwd())
    dashboard.add_argument("--config",type=Path,default=Path("living-room.yaml"))
    dashboard.add_argument("--database",type=Path,default=Path(".deck-the-halls/history.sqlite"))
    dashboard.add_argument("--port",type=int,default=8765)
    review = sub.add_parser("review", help="Generate a room geometry review without optimisation")
    review.add_argument("--root", type=Path, default=Path.cwd())
    review.add_argument("--config", type=Path, default=Path("living-room.yaml"))
    review.add_argument("--output", type=Path, default=Path("geometry-review"))
    validate = sub.add_parser("validate")
    validate.add_argument("--root", type=Path, default=Path.cwd())
    args = parser.parse_args()
    if args.command == "dashboard":
        from .dashboard import serve
        serve(args.root,args.root/args.config,args.root/args.database,args.port)
        return
    if args.command == "master":
        from .optimisation import solve_master
        result = json.dumps(solve_master(json.loads(args.input.read_text())))
        if args.output:
            args.output.write_text(result + "\n")
        else:
            print(result)
        return
    root = args.root.resolve()
    if args.command == "review":
        subprocess.run(["node", "geometry-review.mjs", "--config", str(args.config), "--output", str(args.output)], cwd=root, check=True)
        return
    if args.command == "validate":
        subprocess.run([sys.executable, str(root / "check_plan.py")], cwd=root, check=True)
        return
    names = dict(zip("ABCDEF", ["original", "2", "mixed", "two-200", "3", "hybrid"]))
    cmd = ["node", "solve-continuous.mjs"]
    direct = not args.candidate_only
    if args.solver == "gurobi" and not direct:
        parser.error("--solver gurobi requires --network")
    if direct:
        cmd += ["--network", "--solver", args.solver]
    else:
        cmd.append("--candidate-only")
    if args.cold_start:
        if not direct:
            parser.error("--cold-start requires --network")
        cmd.append("--cold-start")
    if args.no_symmetry_breaking:
        if not direct:
            parser.error("--no-symmetry-breaking requires --network")
        cmd.append("--no-symmetry-breaking")
    if args.scenario:
        cmd += ["--scenario-only", names[args.scenario]]
    subprocess.run(cmd, cwd=root, check=True, env={**os.environ, "DECK_THE_HALLS_PYTHON": sys.executable})


if __name__ == "__main__":
    main()
