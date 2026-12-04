"""Lay out the complete forward 13n3370 height-15 certificate.

Run beside 3370-height15.json and 3370-layout-seeds.json with Regina 7.4.1.
The seeds are the chosen unscaled integer orthogonal layouts. Use
--fresh-layout to choose new layouts with Spherogram 2.4.1, make-grids.py
and lattice.py. Its turn-regularization can choose different valid drawings.
"""
import argparse
import copy
import hashlib
import json
import runpy
from pathlib import Path

import regina

ROOT = Path(__file__).resolve().parent
checker = runpy.run_path(str(ROOT/"check-3370-frames.py"))
arc_id, cyclic = checker["arc_id"], checker["cyclic"]
topology, do_move = checker["topology"], checker["do_move"]
check_frame = checker["check_frame"]


def arc(a, b, points):
    return {"id": arc_id(a,b), "from": list(a), "to": list(b),
            "points": [list(p) for p in points]}


def split_polygon(corners, marks, g, names, upper):
    """Cut an oriented orthogonal polygon at its individually labelled visits."""
    def read(corners):
        path, labels = [], []
        for i, p in enumerate(corners):
            q = corners[(i+1) % len(corners)]
            axis = int(p[0] == q[0])
            path.append(p)
            hits = sorted((abs(z[axis]-p[axis]), z, direction, j)
                          for z,(direction,j) in marks.items() if z[1-axis] == p[1-axis]
                          and min(p[axis],q[axis]) < z[axis] < max(p[axis],q[axis]))
            for _,z,dirn,j in hits:
                name = names[j]
                over = (dirn == "v") == bool(axis)
                labels.append((len(path), (name, upper[name] if over else 1-upper[name])))
                path.append(z)
        ends = {}
        for i,(k,a) in enumerate(labels):
            t,b = labels[(i+1) % len(labels)]
            points = path[k:t+1] if t > k else path[k:] + path[:t+1]
            ends[a] = arc(a,b,points)
        return [a for _,a in labels], ends
    want = topology(g,names,upper)
    for oriented in (corners, list(reversed(corners))):
        word, paths = read(oriented)
        if cyclic(word,want):
            return [paths[v] for v in want]
    raise ValueError("The orthogonalizer changed the labelled orientation")


def register(raw, marks, prev, choose_rotation):
    """Use orientation-preserving quarter turns and increasing axis maps.

    Increasing coordinate maps preserve every incidence, segment ordering
    and overpass. Common named crossings anchor a weighted isotonic fit.
    """
    old = {c["id"]: c["point"] for c in prev["crossings"]} if prev else {}
    def rotate(p, k):
        x,y = p
        return ((x,y),(-y,x),(-x,-y),(y,-x))[k]
    def axis_fit(coords, anchors):
        lo, hi = min(coords), max(coords)
        gap = 870 / max(hi-lo,1)
        def base(t):
            return 500 + gap*(t-(lo+hi)/2)
        # Set a positive lower slope, then fit the remaining monotone part
        # by pooled adjacent violators. Root coordinates prevent drift.
        slope = gap*0.34
        pools = []
        for x in sorted(coords):
            obs = [base(x)] + [v for u,v in anchors if u == x] * 5
            n, total = len(obs), sum(v - slope*(x-lo) for v in obs)
            pools.append(([x], n, total))
            while len(pools) > 1 and pools[-2][2]/pools[-2][1] > pools[-1][2]/pools[-1][1]:
                b,bn,bt = pools.pop(); a,an,at = pools.pop()
                pools.append((a+b,an+bn,at+bt))
        res = {x: total/n + slope*(x-lo) for xs,n,total in pools for x in xs}
        # Preserve display margins even if a conspicuous group of endpoints
        # consistently pulls the fit in one direction.
        a,b = min(res.values()),max(res.values())
        if a < 35 or b > 965:
            shift = 35-a if a<35 else 965-b
            if b-a <= 930:
                res = {x:v+shift for x,v in res.items()}
            else:
                res = {x:35+(v-a)*930/(b-a) for x,v in res.items()}
        return res
    trials = []
    vertices = {tuple(p) for a in raw for p in a["points"]}
    for k in range(4 if old and choose_rotation else 1):
        coords = [rotate(p,k) for p in vertices]
        stable = [(rotate(point,k),old[name]) for name,point in marks.items() if name in old]
        maps = [axis_fit({p[d] for p in coords},[(p[d],q[d]) for p,q in stable]) for d in (0,1)]
        def tr(p):
            pt = rotate(p,k)
            return [round(maps[d][pt[d]], 4) for d in (0,1)]
        cost = sum(sum((a-b)**2 for a,b in zip(tr(marks[name]),q)) for name,q in old.items() if name in marks)
        lookup = {p:tr(p) for p in vertices}
        trials.append((cost,k,lookup))
    _,_,lookup = min(trials, key=lambda t:(t[0],t[1]))
    return [arc(a["from"],a["to"],[lookup[tuple(p)] for p in a["points"]]) for a in raw]


def drawing(g, names, upper, prev, seed, polygon):
    if polygon is not None:
        corners, marks = polygon(g,[])
    else:
        corners = [tuple(p) for p in seed["corners"]]
        marks = {(x,y):(direction,j) for j,x,y,direction in seed["crossings"]}
    raw = split_polygon(corners,marks,g,names,upper)
    positions = {names[j]:p for p,(_,j) in marks.items()}
    return register(raw,positions,prev,polygon is not None)


def integer_layout(frame):
    """Recover the orthogonalizer's coordinate ranks before registration."""
    points = checker["joined_polygon"](frame)
    direction = checker["signed_direction"]
    corners = [p for i,p in enumerate(points)
               if direction(points[i-1],p) != direction(p,points[(i+1)%len(points)])]
    ranks = [{v:i for i,v in enumerate(sorted({p[d] for p in corners}))} for d in (0,1)]
    def rank(p):
        return [ranks[d][p[d]] for d in (0,1)]
    outgoing = {tuple(a["from"]): a["points"] for a in frame["arcs"]}
    marks = []
    for c in frame["crossings"]:
        first,second = outgoing[c["id"],c["overBranch"]][:2]
        marks.append([c["index"],*rank(c["point"]),"v" if first[0] == second[0] else "h"])
    return {"corners":[rank(p) for p in corners],"crossings":marks}


def local_removal(prev, removed, op, start):
    """Delete an empty monogon or smooth both ends of an empty bigon.

    On a bigon interchange its two boundary polylines and separate their
    former common corners by tiny elbows in opposite quadrants. External
    branches keep every bend. The planar verifier checks every result.
    """
    paths = prev["arcs"]
    if op == "r1":
        # For the last remaining crossing both lobes can be monogons.
        # Keep the larger one as the final embedded polygon.
        if len(paths) == 2:
            def area(a):
                ps = a["points"]
                return abs(sum(p[0]*q[1]-q[0]*p[1] for p,q in zip(ps,ps[1:])))
            return [], max(paths,key=area)["points"]
        loops = [i for i,a in enumerate(paths) if a["from"][0] in removed and a["to"][0] in removed]
        if len(loops) != 1:
            raise ValueError("Ambiguous monogon")
        omit = loops[0]
    else:
        c = prev["crossings"][start]
        upper = next(i for i,a in enumerate(paths) if tuple(a["from"]) == (c["id"],c["overBranch"]))
        hi = paths[upper]
        low = [i for i,a in enumerate(paths) if
               {a["from"][0],a["to"][0]} == removed and
               a["from"][1] != next(c["overBranch"] for c in prev["crossings"] if c["id"] == a["from"][0])
               and a["to"][1] != next(c["overBranch"] for c in prev["crossings"] if c["id"] == a["to"][0])]
        if len(low) != 1:
            raise ValueError("Ambiguous bigon")
        change = {upper:low[0],low[0]:upper}
        gaps = []
        for d in range(2):
            levels = sorted({p[d] for a in paths for p in a["points"]})
            gaps.extend(q-p for p,q in zip(levels,levels[1:]))
        eps = min(gaps)/4
        def corner(p,o,q):
            a = checker["signed_direction"](o,p)
            b = checker["signed_direction"](o,q)
            if a[0]*b[0] + a[1]*b[1] != 0:
                raise ValueError("Wrong smoothed corner")
            return [[round(o[d] + r[d]*eps,4) for d in (0,1)]
                    for r in (a,(a[0]+b[0],a[1]+b[1]),b)]
    keep = [i for i,a in enumerate(paths) if a["from"][0] not in removed]
    if not keep:
        raise ValueError("Degenerate bigon")
    result = []
    for i in keep:
        a = paths[i]["from"]
        points = paths[i]["points"][:]
        while paths[i]["to"][0] in removed:
            i = (i+1) % len(paths)
            if op == "r1" and i == omit:
                continue
            extra = paths[i]["points"]
            if op == "r2" and i in change:
                extra = paths[change[i]]["points"]
                if extra[0] != points[-1]:
                    extra = list(reversed(extra))
            if points[-1] != extra[0]:
                raise ValueError("Discontinuous local smoothing")
            if op == "r2":
                points[-1:] = corner(points[-2],points[-1],extra[1])
            points.extend(extra[1:])
        result.append(arc(a,paths[i]["to"],points))
    return result,None


LABELS = {"r3": "Triangle slide", "r2": "Remove a bigon", "r2up": "Introduce a bigon",
          "r1": "Remove a curl", "curl": "Introduce a curl", "switch": "Crossing switch"}


def generate(cert, seeds=None):
    polygon = runpy.run_path(str(ROOT/"make-grids.py"))["polygon"] if seeds is None else None
    g = regina.Link.fromPD(cert["referencePD"])
    names = [f"c{i}" for i in range(g.size())]
    upper = {v:1 for v in names}
    next_id = g.size()
    ops = cert["setup"] + [["switch",i] for i in cert["switches"]] + cert["afterSwitches"]
    frames, moves = [], []
    for i in range(len(ops)+1):
        prev = frames[-1] if frames else None
        phase = "reference" if i == 0 else "setup" if i <= len(cert["setup"]) else (
            "switches" if i <= len(cert["setup"])+2 else "reduction")
        frame = {"number": i, "phase": phase, "crossingCount": g.size(), "encoding": g.tightEncoding()}
        cs = [{"index":j,"id":v,"overBranch":upper[v],"sign":g.crossing(j).sign()} for j,v in enumerate(names)]
        def install(paths, circle, style):
            frame.update(crossings=cs, arcs=paths, layout=style)
            if circle is not None:
                frame["circle"] = circle
            points = {a["from"][0]: a["points"][0] for a in paths}
            for c in cs:
                c["point"] = points[c["id"]]
            check_frame(g,frame)
        if i and ops[i-1][0] == "switch":
            install(copy.deepcopy(prev["arcs"]),None,"fixed switch projection")
        elif i and ops[i-1][0] in ("r1","r2"):
            missing = {c["id"] for c in prev["crossings"]} - set(names)
            try:
                paths, circle = local_removal(prev,missing,*ops[i-1])
                install(paths,circle,"local smoothing")
            except ValueError:
                if not g.size():
                    raise
                install(drawing(g,names,upper,prev,seeds[str(i)] if seeds else None,polygon),
                        None,"registered orthogonal embedding")
        else:
            install(drawing(g,names,upper,prev,seeds[str(i)] if seeds else None,polygon),
                    None,"registered orthogonal embedding")
        frames.append(frame)
        if i:
            op = ops[i-1]
            a,b = checker["site_from_transition"](op[0],prev,frame,op[1])
            moves.append(dict(kind=op[0],label=LABELS[op[0]],operation=op,before=i-1,after=i,
                              siteBefore=a,siteAfter=b))
        if i < len(ops):
            op = ops[i]
            old = {id(g.crossing(j)):(g.crossing(j),name) for j,name in enumerate(names)}
            if op[0] == "switch":
                upper[names[op[1]]] ^= 1
            do_move(g,op)
            names = []
            for j in range(g.size()):
                handle = g.crossing(j)
                if id(handle) in old:
                    name = old[id(handle)][1]
                else:
                    name = f"c{next_id}"
                    next_id += 1
                    upper[name] = 1
                names.append(name)
    return {"schema":"labelled-rectilinear-knot-movie-v1","coordinates":"Cartesian, y up, [0,1000] square",
            "source":"3370-height15.json","frames":frames,"moves":moves}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--fresh-layout",action="store_true",help="Ask Spherogram for new integer layouts")
    parser.add_argument("--write-seeds",type=Path,help="Save the chosen unscaled integer layouts")
    parser.add_argument("--output",type=Path,default=ROOT/"3370-frames.json")
    args = parser.parse_args()
    source = (ROOT/"3370-height15.json").read_bytes()
    cert = json.loads(source)
    seeds = None if args.fresh_layout else json.loads((ROOT/"3370-layout-seeds.json").read_text())
    result = generate(cert,seeds)
    result["sourceSHA256"] = hashlib.sha256(source).hexdigest()
    checker["check"](result,cert)
    args.output.write_text(json.dumps(result,separators=(",",":"))+"\n")
    if args.write_seeds is not None:
        chosen = {f["number"]:integer_layout(f) for f in result["frames"]
                  if f["layout"] == "registered orthogonal embedding"}
        args.write_seeds.write_text(json.dumps(chosen,separators=(",",":"))+"\n")
    print("Wrote and verified all 48 labelled planar drawings and 47 local moves.")
