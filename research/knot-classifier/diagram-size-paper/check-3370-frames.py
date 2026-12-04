"""Verify the labelled planar drawings of the 13n3370 height-15 movie.

python check-3370-frames.py  (requires regina==7.4.1)
The verifier does not run the orthogonal drawing package.
"""
import hashlib
import itertools
import json
from pathlib import Path

import regina

ROOT = Path(__file__).resolve().parent


def require(test, message):
    if not test:
        raise ValueError(message)


def traversal(g):
    out = []
    s = g.component(0)
    for _ in range(2 * g.size()):
        out.append((s.crossing().index(), s.strand()))
        s = s.next()
    return out


def do_move(g, move):
    op, *a = move
    if op == "switch":
        g.change(g.crossing(a[0]))
        return
    if op == "r3":
        ok = g.r3(g.crossing(a[0]), a[1])
    elif op == "r2":
        ok = g.r2(g.crossing(a[0]))
    elif op == "r1":
        ok = g.r1(g.crossing(a[0]))
    elif op == "curl":
        ok = g.r1(g.strand(a[0]), a[1], a[2])
    elif op == "r2up":
        p, u, side, q, v, other = a
        ok = g.r2(g.crossing(p).strand(u), side, g.crossing(q).strand(v), other)
    else:
        raise ValueError(f"Unknown move {op}")
    require(ok, f"Illegal Regina move {move}")


def cyclic(a, b):
    return len(a) == len(b) and (not a or any(a == b[i:] + b[:i] for i in range(len(b))))


def topology(g, names, upper):
    return [(names[i], s if upper[names[i]] else 1 - s) for i, s in traversal(g)]


def arc_id(a, b):
    return f"{a[0]}.{a[1]}>{b[0]}.{b[1]}"


def signed_direction(a, b):
    return tuple((v > u) - (v < u) for u, v in zip(a, b))


def joined_polygon(frame):
    cs, arcs = frame["crossings"], frame["arcs"]
    if not cs:
        require(not arcs, "A circle has no crossing arcs")
        pts = list(map(tuple, frame["circle"]))
        require(pts[0] == pts[-1], "Open final circle")
        return pts[:-1]
    require("circle" not in frame and len(arcs) == 2 * len(cs), "Wrong arc count")
    centres = {c["id"]: tuple(c["point"]) for c in cs}
    pts = []
    for i, arc in enumerate(arcs):
        a, b = arc["from"], arc["to"]
        path = list(map(tuple, arc["points"]))
        require(len(path) >= 2 and all(p != q for p, q in zip(path, path[1:])), "Empty arc segment")
        require(path[0] == centres[a[0]] and path[-1] == centres[b[0]], "Misplaced arc")
        require(b == arcs[(i + 1) % len(arcs)]["from"], "Discontinuous labelled traversal")
        require(arc["id"] == arc_id(a, b), "Wrong port identity")
        pts.extend(path[:-1])
    return pts


def check_frame(g, frame):
    cs, arcs = frame["crossings"], frame["arcs"]
    require(frame["encoding"] == g.tightEncoding(), "Incorrect labelled Regina state")
    require(frame["crossingCount"] == len(cs) == g.size() and g.countComponents() == 1,
            "Wrong crossing/component count")
    require([c["index"] for c in cs] == list(range(len(cs))), "Local labels are out of order")
    names = [c["id"] for c in cs]
    upper = {c["id"]: c["overBranch"] for c in cs}
    require(len(upper) == len(cs) and all(x in (0, 1) for x in upper.values()), "Wrong stable port")
    require(cyclic([tuple(a["from"]) for a in arcs], topology(g, names, upper)),
            "Signed ordered component traversal differs from Regina")
    loc = {tuple(c["point"]): c for c in cs}
    require(len(loc) == len(cs), "Overlapping crossings")
    pts = joined_polygon(frame)
    require(len(pts) >= 4, "Missing polygon")
    tangents = {}
    if arcs:
        for i, arc in enumerate(arcs):
            a = tuple(arc["from"])
            v = signed_direction(arc["points"][0], arc["points"][1])
            prev = arcs[i - 1]["points"]
            require(v == signed_direction(prev[-2], prev[-1]), "Bent strand at a crossing")
            tangents[a] = v
        for c in cs:
            p = c["id"]
            v, w = tangents[p, upper[p]], tangents[p, 1 - upper[p]]
            require(v[0]*w[1] - v[1]*w[0] == c["sign"] == g.crossing(c["index"]).sign(),
                    "Incorrect planar overpass or sign")
    segdirs = [signed_direction(a, b) for a, b in zip(pts, pts[1:] + pts[:1])]
    require(all(abs(v[0]) + abs(v[1]) == 1 for v in segdirs), "Nonrectilinear path")
    turns = [p for i, p in enumerate(pts) if segdirs[i] != segdirs[i-1]]
    segments = list(zip(turns, turns[1:] + turns[:1]))
    require(len(set(turns)) == len(turns), "Touching or repeated bends")
    found = set()
    for (i, (a, b)), (j, (c, d)) in itertools.combinations(enumerate(segments), 2):
        adjacent = j == i + 1 or (i == 0 and j == len(segments) - 1)
        h, k = a[1] == b[1], c[1] == d[1]
        if h == k:
            t = int(not h)
            collinear = a[1-t] == c[1-t]
            disjoint = max(a[t], b[t]) < min(c[t], d[t]) or max(c[t], d[t]) < min(a[t], b[t])
            require(not collinear or disjoint, "Overlapping or backtracking collinear segments")
            continue
        x, y = (c[0], a[1]) if h else (a[0], c[1])
        if not all(min(v[t], w[t]) <= p <= max(v[t], w[t])
                   for v, w in ((a,b), (c,d)) for t,p in enumerate((x,y))):
            continue
        p = x, y
        if adjacent:
            require(p in (a,b) and p in (c,d), "Invalid corner")
        else:
            require(p not in (a,b,c,d) and p in loc and p not in found, "Unmarked planar intersection")
            found.add(p)
    require(found == set(loc), "Marked crossing omitted from the plane")


def site_from_transition(op, before, after, named):
    """Locate the local Reidemeister disk by directed crossing visits."""
    old = [tuple(a["from"]) for a in before["arcs"]]
    new = [tuple(a["from"]) for a in after["arcs"]]
    def edges(word):
        return list(zip(word, word[1:] + word[:1]))
    def site(cs, es, circle=False):
        return dict(crossings=sorted(cs), arcs=sorted(arc_id(a,b) for a,b in es), circle=circle)
    def reduced(word, marked):
        return [v for v in word if v[0] not in marked]
    if op == "switch":
        crossing = before["crossings"][named]["id"]
        require(cyclic(old, new), "Switch changed the underlying branches")
        return site([crossing], []), site([crossing], [])
    if op == "r3":
        start = before["crossings"][named]
        start_port = start["id"], start["overBranch"]
        candidates = []
        for other in itertools.combinations([i for i in range(len(old)) if old[i] != start_port], 2):
            ix = (old.index(start_port), *other)
            pairs = [(i,(i+1) % len(old)) for i in ix]
            if len({i for pair in pairs for i in pair}) != 6:
                continue
            marked = {old[i][0] for pair in pairs for i in pair}
            if len(marked) != 3 or any(old[i][0] == old[j][0] for i,j in pairs):
                continue
            swapped = old[:]
            for i,j in pairs:
                swapped[i], swapped[j] = old[j], old[i]
            if cyclic(swapped, new):
                candidates.append([(old[i],old[j]) for i,j in pairs])
        require(len(candidates) == 1, "Ambiguous Reidemeister III triangle")
        pairs = candidates[0]
        marked = {v[0] for pair in pairs for v in pair}
        return site(marked, pairs), site(marked, [(b,a) for a,b in pairs])
    adding = op in ("curl","r2up")
    full, bare = (new, old) if adding else (old, new)
    marked = {v[0] for v in full} - {v[0] for v in bare}
    require(len(marked) == (1 if op in ("r1","curl") else 2) and cyclic(reduced(full,marked), bare),
            "Move changed nonlocal strand order or the wrong number of crossings")
    # Arcs on the smaller diagram that acquire extra sites; includes outgoing
    # and returning positions on the same crossing, and the crossing-free circle.
    full_edges = set(edges(full))
    bare_arcs = [e for e in edges(bare) if e not in full_edges]
    occupied = [e for e in edges(full) if e[0][0] in marked and e[1][0] in marked]
    if not bare and op == "r1":
        # The one-crossing projection has two closed lobes. The movie keeps
        # one as the final circle; the other is the curl that disappears.
        circle = [tuple(p) for p in after["circle"][:-1]]
        kept = [a for a in before["arcs"] if cyclic([tuple(p) for p in a["points"][:-1]],circle)]
        require(len(kept) == 1, "The final circle must be the retained lobe")
        occupied.remove((tuple(kept[0]["from"]),tuple(kept[0]["to"])))
    disk, approach = site(marked, occupied), site([], bare_arcs, not bare)
    return (approach, disk) if adding else (disk, approach)


def check(data, cert):
    g = regina.Link.fromPD(cert["referencePD"])
    ops = cert["setup"] + [["switch", i] for i in cert["switches"]] + cert["afterSwitches"]
    require((len(cert["setup"]),cert["switches"],len(cert["afterSwitches"])) == (26,[12,14],19),
            "Unexpected witness or phase boundaries")
    frames, moves = data["frames"], data["moves"]
    require(len(ops) == len(moves) == 47 and len(frames) == 48, "Missing movie step")
    used_names = set()
    for i, frame in enumerate(frames):
        require(frame["number"] == i, "Unordered frame")
        phase = "reference" if i == 0 else "setup" if i <= 26 else "switches" if i <= 28 else "reduction"
        require(frame["phase"] == phase, "Wrong phase")
        check_frame(g, frame)
        names = [v["id"] for v in frame["crossings"]]
        used_names.update(names)
        if i == len(cert["setup"]):
            require(g.tightEncoding() == cert["diagramEncoding"] and
                    g.sig(False) == cert["sourceSignatureWithoutReflection"], "Incorrect switch diagram")
        if i == len(ops):
            break
        move, op = moves[i], ops[i]
        require(move["operation"] == op and (move["before"],move["after"]) == (i,i+1),
                "Movie disagrees with the original certificate")
        old_handles = [g.crossing(j) for j in range(g.size())]
        do_move(g, op)
        next_frame = frames[i+1]
        for j, c in enumerate(next_frame["crossings"]):
            # Regina keeps existing crossing objects through every move in
            # this sequence, including switches and reindexing after removal.
            match = next((k for k,o in enumerate(old_handles) if o is g.crossing(j)), None)
            if match is None:
                require(c["id"] not in used_names, "Recycled a deleted crossing ID")
            else:
                prev = frame["crossings"][match]
                switched = op[0] == "switch" and op[1] == match
                require(c["id"] == prev["id"] and c["overBranch"] == prev["overBranch"] ^ switched,
                        "Lost physical crossing or branch identity")
        a, b = site_from_transition(op[0], frame, next_frame, op[1])
        require((a,b) == (move["siteBefore"],move["siteAfter"]), "Incorrect local move sites")
        if op[0] == "switch":
            require(frame["arcs"] == next_frame["arcs"], "Crossing switch moved the projection")
    require(max(f["crossingCount"] for f in frames) == 15 and g.size() == 0 and
            g.countComponents() == 1, "Wrong height or terminal circle")


if __name__ == "__main__":
    data = json.loads((ROOT/"3370-frames.json").read_text())
    source = (ROOT/"3370-height15.json").read_bytes()
    require(data["sourceSHA256"] == hashlib.sha256(source).hexdigest(), "Certificate digest differs")
    check(data,json.loads(source))
    print("Verified all 48 labelled planar states, 47 move sites, 2 fixed-projection switches and one circle.")
