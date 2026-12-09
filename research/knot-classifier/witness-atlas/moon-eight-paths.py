"""Build or replay two four-switch paths through the unknot, with eight-crossing endpoints.

python moon-eight-paths.py --check
python moon-eight-paths.py --build
Requires Python 3.10+, Regina 7.4.1 and Spherogram 2.4.1.
"""
import argparse
from itertools import product
import json
from pathlib import Path

import regina

from frames import check_picture, path_for_trace
from verify import Atlas, FIELDS, Invalid, apply_move, labelled

HERE = Path(__file__).resolve().parent
DATA = HERE / "moon-eight-paths.json"
TARGET_REDUCTIONS = {
    "8_3": [["switch",0], ["switch",1], ["r2",0], ["r2",0], ["r1",0], ["r1",1], ["r1",0], ["r1",0]],
    "8_12": [["switch",0], ["switch",4], ["r2",7], ["r1",5], ["r1",4], ["r2",0], ["r1",0], ["r1",0]],
}


def inverse_candidates(link, old_op):
    n = link.size()
    if old_op == "switch":
        for i in range(n):
            yield ["switch", i]
    elif old_op == "r1":
        arcs = product(range(n), (0, 1)) if n else [(-1, 0)]
        for (i, strand), side, sign in product(arcs, (0, 1), (-1, 1)):
            yield ["r1up", i, strand, side, sign]
    elif old_op == "r2":
        arcs = list(product(range(n), (0, 1), (0, 1)))
        for first, second in product(arcs, repeat=2):
            yield ["r2up", *first, *second]
    else:
        raise ValueError(f"Unexpected reduction {old_op}")


def append_inverse(link, old_op, expected):
    for move in inverse_candidates(link, old_op):
        after = regina.Link(link)
        try:
            apply_move(after, move)
        except Invalid:
            continue
        if after.sig(False, False) == expected:
            return after, move
    raise ValueError(f"Missing inverse of {old_op} with oriented signature {expected}")


def upper_path(atlas, catalog, name, pd):
    seed = next(p for p in catalog["proofs"] if p["id"] == "W3-4-01")
    states, moves = atlas.trace(seed)
    join = len(moves)
    diagram = states[-1]
    original = regina.Link.fromPD(pd)
    toward_circle = regina.Link(original)
    sigs = [toward_circle.sig(False, False)]
    for move in TARGET_REDUCTIONS[name]:
        apply_move(toward_circle, move)
        sigs.append(toward_circle.sig(False, False))
    assert diagram.size() == toward_circle.size() == 0
    assert diagram.countComponents() == toward_circle.countComponents() == 1
    assert diagram.sig(False, False) == sigs[-1]
    for old_move, expected in zip(reversed(TARGET_REDUCTIONS[name]), reversed(sigs[:-1]), strict=True):
        diagram, move = append_inverse(diagram, old_move[0], expected)
        moves.append(move)
    record = atlas.check({"kind":"path", "start":"W3-4", "target":labelled(diagram), "moves":moves,
                          "credit":"Geometric Tree Search project, two standard unknotting drawings"})
    return record, join


def verify_metadata(atlas, record, name, references, join):
    assert atlas.check({k:v for k,v in record.items() if k in FIELDS}) == record
    states, moves = atlas.trace(record)
    assert record["start"] == "W3-4" and record["switches"] == 4
    assert states[0].sig(False,False) == regina.Link.fromPD(references["8_18"]).sig(False,False)
    assert states[-1].sig(False,False) == regina.Link.fromPD(references[name]).sig(False,False)
    assert states[join].size() == 0 and states[join].countComponents() == 1
    steps = [i + 1 for i, m in enumerate(moves) if m[0] == "switch"]
    counts = [states[i-1].size() for i in steps]
    assert counts == [8, 8, 8, 8] and steps[1] <= join < steps[2]
    assert max(state.size() for state in states) == 8
    return states, moves, {
        "record":record, "namedTarget":name, "targetPD":references[name],
        "signedTargetSignature":states[-1].sig(False,False), "unknotStep":join,
        "switchSteps":steps, "switchCrossings":counts, "maxFrameCrossings":8,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--check", action="store_true")
    mode.add_argument("--build", action="store_true")
    args = parser.parse_args()
    if not __debug__:
        parser.error("Enable Python assertions for the replay checks")
    catalog = json.loads((HERE/"catalog.json").read_bytes())
    atlas = Atlas(catalog)
    pilot = json.loads((HERE.parent/"grid-exchange/knotinfo-pilot.json").read_bytes())
    refs = {row["name"]: row["pd"] for row in pilot["cases"]}
    entries = []
    saved = json.loads(DATA.read_bytes()) if args.check else []
    if args.check:
        assert [entry["namedTarget"] for entry in saved] == list(TARGET_REDUCTIONS)
    for i, name in enumerate(TARGET_REDUCTIONS):
        record, join = upper_path(atlas, catalog, name, refs[name])
        states, moves, metadata = verify_metadata(atlas, record, name, refs, join)
        if args.build:
            movie = path_for_trace(states, moves)
            movie["moves"] = moves
        else:
            movie = saved[i]["movie"]
            assert {k:v for k,v in saved[i].items() if k != "movie"} == metadata
        assert moves == movie["moves"]
        for link, frame in zip(states, movie["frames"], strict=True):
            check_picture(link, movie["drawings"][frame["drawing"]], frame["flips"])
        entries.append({**metadata, "movie":movie})
        print(name, record["id"], "switch steps", metadata["switchSteps"], "unknot frame", join,
              "crossings at switches", metadata["switchCrossings"], "frames", len(states))
    if args.build:
        DATA.write_text(json.dumps(entries,separators=(",",":"))+"\n")


if __name__ == "__main__":
    main()
