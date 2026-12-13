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
    review = sub.add_parser("review", help="Generate a room geometry review without optimisation")
    review.add_argument("--root", type=Path, default=Path.cwd())
    review.add_argument("--config", type=Path, default=Path("living-room.yaml"))
    review.add_argument("--output", type=Path, default=Path("geometry-review"))
    validate = sub.add_parser("validate")
    validate.add_argument("--root", type=Path, default=Path.cwd())
    args = parser.parse_args()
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
    if args.scenario:
        cmd += ["--scenario-only", names[args.scenario]]
    subprocess.run(cmd, cwd=root, check=True, env={**os.environ, "DECK_THE_HALLS_PYTHON": sys.executable})
