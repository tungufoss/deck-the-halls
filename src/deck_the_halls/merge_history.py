"""Collect independent scenario histories without reusing event or snapshot IDs."""
import sqlite3
from pathlib import Path
import sys

def merge(root, destination):
    sources=sorted(Path(root).rglob("history.sqlite"))
    if not sources:raise ValueError("No individual run databases found")
    destination=Path(destination)
    destination.parent.mkdir(parents=True,exist_ok=True)
    if destination.exists():raise ValueError("Destination must be new")
    with sqlite3.connect(sources[0]) as first, sqlite3.connect(destination) as db:
        first.backup(db)
    for source in sources[1:]:
        with sqlite3.connect(destination) as dest, sqlite3.connect(source) as src:
            for run in src.execute("SELECT * FROM runs"):
                if dest.execute("SELECT 1 FROM runs WHERE id=?",(run[0],)).fetchone():
                    raise ValueError(f"Duplicate run {run[0]}")
                dest.execute("INSERT INTO runs VALUES (?,?,?,?,?,?)",run)
            for table,columns in (("events","run_id,created,payload"),
                                  ("snapshots","run_id,created,payload,plan")):
                for row in src.execute(f"SELECT {columns} FROM {table} ORDER BY id"):
                    dest.execute(f"INSERT INTO {table} ({columns}) VALUES ({','.join('?' for _ in row)})",row)
    with sqlite3.connect(destination) as db:
        if db.execute("PRAGMA integrity_check").fetchone()[0]!="ok":
            raise ValueError("Merged database failed integrity check")

if __name__=="__main__":
    merge(*sys.argv[1:])
