"""Rebuild the committed SVG glyph paths with LaTeX and dvisvgm.

The site build reads the checked-in atlas and does not require TeX.
"""
import json
import re
import subprocess
import tempfile
import xml.etree.ElementTree as ET
from pathlib import Path

HERE = Path(__file__).resolve().parent
LABELS = {
    **{f"J_{i}": f"J_{i}" for i in range(4)},
    "J_3^'": r"J_3^{\prime}",
    **{f"s_{i}": f"s_{i}" for i in range(1, 4)},
    "G_8": "G_8", "G_5": "G_5",
    **{f"G_8^{side}": f"G_8^{side}" for side in "LMR"},
}

def main():
    with tempfile.TemporaryDirectory(prefix="twinkly-tex-") as tmp:
        work = Path(tmp)
        pages = []
        for i, tex in enumerate(LABELS.values()):
            pages.append(
                r"\setbox\mathbox=\hbox{$" + tex + r"$}" + "\n"
                + r"\typeout{METRIC:" + str(i) + r":\the\wd\mathbox}" + "\n"
                + r"\noindent\box\mathbox\newpage" + "\n"
            )
        source = (r"\documentclass{article}" + "\n" + r"\pagestyle{empty}" + "\n"
                  + r"\begin{document}\newbox\mathbox" + "\n" + "".join(pages)
                  + r"\end{document}")
        (work / "labels.tex").write_text(source, encoding="utf-8")
        result = subprocess.run(["latex", "-interaction=nonstopmode", "-halt-on-error", "labels.tex"],
                                cwd=work, capture_output=True, text=True, check=True, timeout=180)
        widths = {int(i): float(w) for i, w in re.findall(r"METRIC:(\d+):([\d.]+)pt", result.stdout)}
        subprocess.run(["dvisvgm", "--no-fonts", "--exact", "--bbox=min", "--page=1-",
                        "--output=label-%p.svg", "labels.dvi"], cwd=work, check=True, timeout=180)
        atlas = {}
        for i, key in enumerate(LABELS):
            root = ET.parse(sorted(work.glob("label-*.svg"))[i]).getroot()
            defs = {e.attrib["id"]: e.attrib["d"] for e in root.iter()
                    if e.tag.endswith("}path") and "id" in e.attrib}
            uses = [e for e in root.iter() if e.tag.endswith("}use")]
            ox, oy = float(uses[0].attrib["x"]), float(uses[0].attrib["y"])
            paths = []
            for e in uses:
                ref = next(v for k, v in e.attrib.items() if k.endswith("href"))
                paths.append({"d": defs[ref[1:]], "x": round(float(e.attrib["x"])-ox, 5),
                              "y": round(float(e.attrib["y"])-oy, 5)})
            atlas[key] = {"width": round(widths[i] * 72 / 72.27, 6), "paths": paths}
        (HERE / "figure-math-paths.json").write_text(
            json.dumps(atlas, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

if __name__ == "__main__":
    main()
