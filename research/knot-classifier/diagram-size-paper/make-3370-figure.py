"""Typeset the pre-switch projection and local overpasses from the movie data."""
import json
import math
import os
from pathlib import Path
import shutil
import subprocess
import tempfile


HERE = Path(__file__).resolve().parent


def point(x, y):
    return f"({x:.3f},{y:.3f})"


def figure(frames):
    source, first, second = frames[26:29]
    arcs = source["arcs"]
    sites = [12, 14]
    if len(source["crossings"]) != 15 or not all(frame["arcs"] == arcs for frame in (first, second)):
        raise ValueError("The marked projection must stay fixed during both switches")
    lines = []
    all_points = [xy for arc in arcs for xy in arc["points"]]
    xs, ys = zip(*all_points)
    scale = min(178 / (max(xs) - min(xs)), 169 / (max(ys) - min(ys)))
    def place(xy):
        x, y = xy
        return 94 + (x - (min(xs) + max(xs))/2) * scale, 89 + (y - (min(ys) + max(ys))/2) * scale

    def marker(k, x, y, radius):
        if k == sites[0]:
            lines.append(r"\draw[markA]" + point(x, y) + f" circle[radius={radius:.3f}bp];")
        else:
            lines.append(r"\draw[markB]" + point(x-radius, y-radius) +
                         " rectangle " + point(x+radius, y+radius) + ";")

    def line(style, a, b):
        lines.append(r"\draw[" + style + "] " + point(*a) + "--" + point(*b) + ";")

    def overpass(x, y, horizontal, gap, border):
        dx, dy = (gap, 0) if horizontal else (0, gap)
        # Removing the underpass end caps first keeps the visible overpass
        # continuous even at the closely spaced crossings of the full diagram.
        line(f"white,line width={border:.3f}bp,line cap=butt", (x-dx, y-dy), (x+dx, y+dy))
        line("strand", (x-dx, y-dy), (x+dx, y+dy))

    def directions(frame):
        result = []
        for i, c in enumerate(frame["crossings"]):
            if c["index"] != i:
                raise ValueError("Crossings are out of Regina order")
            arc = next(a for a in frame["arcs"] if a["from"] == [c["id"], c["overBranch"]])
            a, b = arc["points"][:2]
            result.append(a[1] == b[1])
        return result

    axes, once, twice = [directions(f) for f in (source, first, second)]
    if ([i for i in range(15) if axes[i] != once[i]],
        [i for i in range(15) if once[i] != twice[i]]) != ([12], [14]):
        raise ValueError("Mismatch between displayed switch sites and certificate")
    for arc in arcs:
        lines.append(r"\draw[strand] " + "--".join(point(*place(p)) for p in arc["points"]) + ";")
    for i, c in enumerate(source["crossings"]):
        x, y = place(c["point"])
        shortest = min(math.dist(a["points"][0], a["points"][1]) for a in arcs if a["from"][0] == c["id"])
        bridge = min(3.25, shortest * scale * .32)
        overpass(x, y, axes[i], bridge, min(5.4, 1.8*bridge))
    for i in sites:
        x, y = place(source["crossings"][i]["point"])
        marker(i, x, y, 4.25)
    lines.extend([r"\node[anchor=base] at (255,157) {Before};",
                  r"\node[anchor=base] at (307,157) {After};"])
    for k, y in zip(sites, (115, 57)):
        marker(k, 206, y, 7.4)
        lines.append(r"\node at " + point(206, y) + " {$" + str(k) + "$};")
        for x, horizontal in ((255, axes[k]), (307, twice[k])):
            line("strand", (x-14, y), (x+14, y))
            line("strand", (x, y-14), (x, y+14))
            overpass(x, y, horizontal, 6, 6)
    return "\n".join(lines)


def main():
    frames = json.loads((HERE/"3370-frames.json").read_bytes())["frames"]
    drawing = figure(frames)
    header = r"""
\documentclass{article}
\usepackage[T1]{fontenc}
\usepackage{lmodern,tikz}
\pagestyle{empty}
\begin{document}
\setbox0=\hbox{\begin{tikzpicture}[x=1bp,y=1bp,font=\small,
 strand/.style={draw=black!88,line width=1.4bp,line cap=round,line join=round},
 markA/.style={draw={rgb,255:red,160;green,64;blue,37},line width=.9bp},
 markB/.style={draw={rgb,255:red,17;green,103;blue,99},line width=.9bp}]
\path[use as bounding box] (0,0) rectangle (327,178);
"""
    footer = r"""
\end{tikzpicture}}
\pdfpagewidth=\wd0 \pdfpageheight=\dimexpr\ht0+\dp0\relax
\pdfhorigin=0pt \pdfvorigin=0pt
\shipout\vbox{\offinterlineskip\box0}
\end{document}
"""
    with tempfile.TemporaryDirectory() as temp:
        root = Path(temp)
        (root/"projection.tex").write_text(header+drawing+footer)
        env = dict(os.environ, SOURCE_DATE_EPOCH="1796256000", FORCE_SOURCE_DATE="1")
        subprocess.run(["pdflatex", "-halt-on-error", "-interaction=batchmode", "-no-shell-escape",
                        "projection.tex"], cwd=root, env=env, check=True)
        shutil.copyfile(root/"projection.pdf", HERE/"3370-marked.pdf")


if __name__ == "__main__":
    main()
