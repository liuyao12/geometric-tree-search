"""Replay and register the signed twelve-crossing edge from 12n430 to 8_12."""
import argparse
import json
from pathlib import Path
import runpy

import regina
from spherogram import Link

from frames import check_picture, path_for_trace
from verify import Atlas, apply_move, labelled

HERE = Path(__file__).resolve().parent
LIFT = runpy.run_path(str(HERE/"moon-path.py"))["lift"]


def signature(link):
    return link.sig(False, False)


def build(atlas):
    search = HERE.parent/"learned-reidemeister"
    data = json.loads((search/"moon-delta1-check.json").read_bytes())
    entry = next(item for item in data["tableEdges"] if item["source"] == "8_12" and
                 item["name"] == "K12n430" and not item["mirror"])
    pilot = json.loads((HERE.parent/"grid-exchange/knotinfo-pilot.json").read_bytes())
    target = regina.Link.fromPD(next(item["pd"] for item in pilot["cases"] if item["name"] == "8_12"))
    named_source = regina.Link.fromPD([[i+1 for i in row] for row in Link("K12n430").PD_code()])
    toward_target, source_side = entry["endpointProofs"]
    assert signature(target) == toward_target["reference"]
    assert signature(named_source) == source_side["reference"]
    assert source_side["path"]["moves"] == []
    if source_side["path"]["reverse"]:
        named_source.reverse()
    if toward_target["path"]["reverse"]:
        target.reverse()
    code, mask, index = entry["projection"]
    on_shadow = regina.ModelLinkGraph.fromPlantri(code).generateAnyLink()
    for crossing in on_shadow.crossings():
        if bool(mask & (1 << crossing.index())) != (crossing.sign() < 0):
            on_shadow.change(crossing)
    expected = signature(on_shadow)
    on_shadow.change(on_shadow.crossing(index))
    assert signature(on_shadow) == signature(named_source) == source_side["path"]["start"]
    assert expected == toward_target["path"]["start"]
    # Use the table diagram's own labels throughout the movie.
    current, first_move = LIFT(named_source, "switch", expected)
    moves = [first_move]
    for step in toward_target["path"]["moves"]:
        canonical = regina.Link.fromSig(expected)
        apply_move(canonical, step)
        expected = signature(canonical)
        current, move = LIFT(current, step[0], expected)
        moves.append(move)
    assert signature(current) == signature(target) == toward_target["path"]["end"]
    raw = {"kind":"edge", "start":labelled(named_source), "target":labelled(current), "moves":moves,
           "credit":"Geometric Tree Search project, Alexander-polynomial-one neighbour search"}
    record = atlas.check(raw, with_distance=True)
    assert record["distance"] == {"lower":1,"upper":1,"source_determinant":"1","target_determinant":"29"}
    assert len(record["moves"]) == 12 and record["switches"] == 1 and named_source.size() == 12
    return record


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--register", action="store_true")
    mode.add_argument("--check", action="store_true")
    args = parser.parse_args()
    if not __debug__:
        parser.error("Enable assertions for signed endpoint verification")
    catalog, frames, distances = [json.loads((HERE/f).read_bytes()) for f in ("catalog.json","frames.json","distances.json")]
    atlas = Atlas(catalog)
    record = build(atlas)
    states, primitive = atlas.trace(record)
    distance = record.pop("distance")
    key = record["id"]
    if args.register:
        if key not in atlas.edges:
            catalog["edges"].append(record)
        if key not in frames["paths"]:
            movie = path_for_trace(states, primitive)
            remap = []
            for picture in movie["drawings"]:
                picture = json.loads(json.dumps(picture))
                if picture not in frames["drawings"]:
                    frames["drawings"].append(picture)
                remap.append(frames["drawings"].index(picture))
            frames["paths"][key] = [dict(frame, drawing=remap[frame["drawing"]]) for frame in movie["frames"]]
        distances["edges"][key] = distance
    atlas = Atlas(catalog)
    assert atlas.edges[key] == record and distances["edges"][key] == distance
    for state, frame in zip(states, frames["paths"][key], strict=True):
        check_picture(state, frames["drawings"][frame["drawing"]], frame["flips"])
    wrapper = {"kind":"path", "credit":"Replay check", "start":record["start"],
               "target":record["target"], "moves":[["use",key]]}
    assert atlas.check(wrapper)["dependencies"] == [key]
    if args.register:
        for name, data in (("catalog",catalog),("frames",frames),("distances",distances)):
            options = {"indent":2} if name == "distances" else {"separators":(",",":")}
            (HERE/(name+".json")).write_text(json.dumps(data,**options)+"\n")
    print(key, "site", primitive[0][1], len(states), "checked frames; dependency replay passed")


if __name__ == "__main__":
    main()
