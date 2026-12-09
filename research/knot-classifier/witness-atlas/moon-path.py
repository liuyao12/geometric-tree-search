"""Rebuild the continuous two-switch atlas replay from signed Moon GCTS edges."""
import argparse
import json
from pathlib import Path
import runpy

import regina

from frames import check_picture, path_for_trace
from verify import Atlas, apply_move, labelled


ROOT = Path(__file__).resolve().parent
SEARCH = ROOT.parent / "learned-reidemeister"
GCTS = runpy.run_path(str(SEARCH / "moon-gcts.py"))
INVERSE = {"r1": "r1up", "r2": "r2up", "r3": "r3", "switch": "switch"}


def leg(edge):
    """Oriented signatures along the path from the left reference to the right."""
    base = regina.Link.fromSig(edge["shadow"])
    sides = []
    for side in range(2):
        mask = edge["sourceMask"] ^ (edge["switchMask"] if side else 0)
        current = GCTS["signed"](base, mask)
        track = [current.sig(False, False)]
        for move in edge["reductions"][side]:
            current = regina.Link.fromSig(track[-1])
            apply_move(current, move)
            track.append(current.sig(False, False))
        sides.append(track)
    if edge["switchMask"].bit_count() != 1:
        raise ValueError("Expected a single-switch edge")
    switches = (list(reversed([INVERSE[m[0]] for m in edge["reductions"][0]]))
                + ["switch"] + [m[0] for m in edge["reductions"][1]])
    return list(reversed(sides[0])) + sides[1], switches


def candidates(link, operation):
    if operation == "switch":
        return ([operation,i] for i in range(link.size()))
    if operation == "r1up":
        return ([operation,i,s,side,sign] for i in range(link.size()) for s in (0,1)
                for side in (0,1) for sign in (-1,1))
    return (list(m) for m in GCTS["isotopies"](link, operation == "r2up") if m[0] == operation)


def lift(link, operation, expected):
    """Transport one canonical move to the current crossing labels."""
    for move in candidates(link, operation):
        after = regina.Link(link)
        apply_move(after, move)
        if after.sig(False, False) == expected:
            return after, move
    raise ValueError(f"No labelled {operation} reached {expected}")


def colouring_certificate(link, prime=11, t=5):
    """RREF of the Alexander colouring equations, one variable per outgoing half-arc."""
    data = labelled(link)
    visits, signs = data["visits"], data["signs"]
    n = len(visits)
    over = {v:i for i,v in enumerate(visits) if v > 0}
    matrix = [[0]*n for _ in visits]
    for i, visit in enumerate(visits):
        row = matrix[i]
        row[i] = 1
        weight = 1 if visit > 0 else pow(t, signs[-visit-1], prime)
        row[(i-1)%n] -= weight
        if visit < 0:
            row[over[-visit]] -= 1-weight
    reduced = [[v%prime for v in row] for row in matrix]
    pivots = []
    for col in range(n):
        r = len(pivots)
        pivot = next((j for j in range(r,n) if reduced[j][col]),None)
        if pivot is None:
            continue
        reduced[r], reduced[pivot] = reduced[pivot], reduced[r]
        unit = pow(reduced[r][col], -1, prime)
        reduced[r] = [v*unit%prime for v in reduced[r]]
        for j in range(n):
            if j != r and reduced[j][col]:
                factor = reduced[j][col]
                reduced[j] = [(a-factor*b)%prime for a,b in zip(reduced[j],reduced[r])]
        pivots.append(col)
    return {"variables":n, "rank":len(pivots), "colouring_dimension":n-len(pivots),
            "pivot_columns":pivots}


def build():
    data = json.loads((SEARCH / "moon-gcts-witnesses.json").read_bytes())
    cases = json.loads(GCTS["PILOT"].read_bytes())["cases"]
    references = {row["name"]:regina.Link.fromPD(row["pd"]) for row in cases}
    figure = references["4_1"]
    composite = regina.Link(figure)
    composite.composeWith(figure)
    signatures_a, ops_a = leg(data["edges"][1096])
    signatures_b, ops_b = leg(data["edges"][1120])
    if signatures_a[0] != signatures_b[0] or signatures_a[0] != figure.sig(False, False):
        raise ValueError("The two edges must join at the signed figure-eight diagram")
    reverse_source = composite.sig(False, False) != signatures_a[-1]
    if reverse_source:
        composite.reverse()
    if composite.sig(False, False) != signatures_a[-1] or references["8_16"].sig(False, False) != signatures_b[-1]:
        raise ValueError("Named endpoint diagram mismatch")
    inverse = INVERSE | {"r1up":"r1","r2up":"r2"}
    ops = [inverse[op] for op in reversed(ops_a)] + ops_b
    sigs = list(reversed(signatures_a)) + signatures_b[1:]
    current = composite
    moves = []
    for operation, expected in zip(ops, sigs[1:], strict=True):
        current, move = lift(current, operation, expected)
        moves.append(move)
    raw = {"kind":"path", "credit":"Geometric Tree Search project, Moon signed-shadow search",
           "start":labelled(composite), "target":labelled(current), "moves":moves}
    atlas = Atlas(json.loads((ROOT / "catalog.json").read_bytes()))
    record = atlas.check(raw, with_distance=True)
    states, moves = atlas.trace(record)
    if [g.sig(False, False) for g in states] != sigs or record["switches"] != 2:
        raise ValueError("Atlas replay disagrees with the signed source paths")
    trace = [colouring_certificate(g)["colouring_dimension"] for g in states]
    for move, left, right in zip(moves,trace[:-1],trace[1:],strict=True):
        if abs(left-right) > int(move[0] == "switch"):
            raise ValueError("Colouring dimensions disagree with the checked operation")
    lower = abs(trace[0]-trace[-1])
    if lower != record["switches"]:
        raise ValueError("Endpoint colouring dimensions no longer prove this path optimal")
    obstruction = {"field":11, "parameter":5, "start":colouring_certificate(states[0]),
                   "end":colouring_certificate(states[-1]), "lower":lower, "dimension_trace":trace}
    movie = path_for_trace(states, moves)
    movie["moves"] = moves
    return {"record":record, "movie":movie, "join_step":len(ops_a), "signatures":sigs,
            "edge_indices":[1096,1120], "endpoint_names":["4_1#4_1","8_16"],
            "endpoint_orientation_reversed":[reverse_source,False], "obstruction":obstruction}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="Replay the posted certificate and check its stored lattice drawings.")
    args = parser.parse_args()
    result = build()
    output = ROOT / "moon-path.json"
    if args.check:
        stored = json.loads(output.read_bytes())
        movie = stored.pop("movie")
        result.pop("movie")
        if json.loads(json.dumps(result)) != stored:
            raise ValueError("Published certificate differs from the reconstructed GCTS path")
        atlas = Atlas(json.loads((ROOT / "catalog.json").read_bytes()))
        states, moves = atlas.trace(result["record"])
        if moves != movie["moves"]:
            raise ValueError("Movie move list differs from replay")
        for state, frame in zip(states, movie["frames"], strict=True):
            check_picture(state, movie["drawings"][frame["drawing"]], frame["flips"])
    else:
        output.write_text(json.dumps(result,separators=(",",":"))+"\n")
    print(f'{result["record"]["id"]}: {len(result["record"]["moves"])} moves, '
          f'{result["record"]["switches"]} switches, colouring lower bound {result["obstruction"]["lower"]}')
