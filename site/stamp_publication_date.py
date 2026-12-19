"""Stamp visible publication dates from source commits, never the build clock."""
import argparse
from datetime import datetime, timezone
from pathlib import Path
import re


def parse_date(value):
    stamp = datetime.fromisoformat(value.strip().replace("Z", "+00:00"))
    if stamp.tzinfo is None:
        raise ValueError("Commit timestamps must include a timezone")
    return stamp.astimezone(timezone.utc)


def stamp(site, docs_date, experiment_date):
    updated = max(parse_date(docs_date), parse_date(experiment_date)).date().isoformat()
    for filename, field in (("index.qmd", "date"), ("methods.qmd", "date-modified")):
        path = site / filename
        text = path.read_bytes().decode("utf-8")
        front = re.match(r"\A---\r?\n(.*?)\r?\n---", text, re.S)
        if not front:
            raise ValueError(f"Missing YAML front matter in {filename}")
        body, count = re.subn(
            rf"(?m)^{re.escape(field)}:[^\r\n]*", f"{field}: {updated}", front.group(1)
        )
        if count != 1:
            raise ValueError(f"Expected one {field} in {filename}, found {count}")
        result = text[:front.start(1)] + body + text[front.end(1):]
        path.write_bytes(result.encode("utf-8"))
    return updated


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("docs_date")
    parser.add_argument("experiment_date")
    parser.add_argument("--site", type=Path, default=Path("site"))
    args = parser.parse_args()
    print(f"Publication date: {stamp(args.site, args.docs_date, args.experiment_date)}")

