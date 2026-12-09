"""Search the ten switch sites of 10_17; join the winning leg to atlas seed W3-4-01."""
import argparse
from collections import deque
import json
from pathlib import Path
import runpy
import subprocess

import regina
from spherogram import Link

from frames import check_picture, path_for_trace
from verify import Atlas, apply_move, knot_determinant, labelled

HERE = Path(__file__).resolve().parent
SMALL = runpy.run_path(str(HERE/"moon-eight-paths.py"))
REFERENCE = "10_17"


def reduce_to_circle(link):
    queue = deque([(link,[])])
    visited = {link.sig(False,False)}
    expanded = 0
    while queue:
        state,path = queue.popleft()
        expanded += 1
        if state.size() == 0:
            assert state.countComponents() == 1
            return path, len(visited), expanded
        for op in ("r1","r2","r3"):
            # Leave one curl for insertion on the crossing-free circle in reverse.
            if op == "r2" and state.size() == 2:
                continue
            for c in state.crossings():
                for extra in ([[0],[1]] if op=="r3" else [[]]):
                    if not getattr(state,"has"+op.upper())(c,*extra):
                        continue
                    after = regina.Link(state)
                    move = [op,c.index(),*extra]
                    apply_move(after,move)
                    sig = after.sig(False,False)
                    if sig not in visited:
                        visited.add(sig)
                        queue.append((after,path+[move]))
    return None, len(visited), expanded


def search(diagram):
    neighbours = []
    for c in diagram.crossings():
        incident = {getattr(c.strand(s),step)().crossing().index()
                    for s in (0,1) for step in ("next","prev")}
        neighbours.append(sorted(incident))
    board = {"neighbours":neighbours,"seed":15017,"maxSwitches":1,"fixedSource":True}
    scheduler = HERE.parent/"learned-reidemeister/moon-gcts-order.mjs"
    run = subprocess.run(["node",str(scheduler)],input=json.dumps([board]),text=True,check=True,capture_output=True)
    order = [mask.bit_length()-1 for mask in json.loads(run.stdout)[0]["switchSets"]]
    assert sorted(order)==list(range(diagram.size()))
    trials = []
    for site in order:
        after = regina.Link(diagram)
        apply_move(after,["switch",site])
        determinant = knot_determinant(after)
        trial = {"site":site,"switchedDeterminant":determinant}
        trials.append(trial)
        if determinant == 1:
            reductions,trial["statesReached"],trial["statesExpanded"] = reduce_to_circle(after)
            if reductions is not None:
                return [["switch",site],*reductions],{"seed":board["seed"],"completeSwitchOrder":order,"trials":trials}
    raise ValueError("No checked unknot reduction")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--build", action="store_true")
    mode.add_argument("--check", action="store_true")
    args = parser.parse_args()
    if not __debug__:
        parser.error("Enable assertions for the signed replay")
    catalog = json.loads((HERE/"catalog.json").read_bytes())
    atlas = Atlas(catalog)
    seed = next(p for p in catalog["proofs"] if p["id"]=="W3-4-01")
    states,moves = atlas.trace(seed)
    join = len(moves)
    current = states[-1]
    reference = regina.Link.fromPD([[i+1 for i in row] for row in Link(REFERENCE).PD_code()])
    assert knot_determinant(reference)==41
    target_moves,experiment = search(reference)
    toward_circle = regina.Link(reference)
    sigs = [toward_circle.sig(False,False)]
    for move in target_moves:
        apply_move(toward_circle,move)
        sigs.append(toward_circle.sig(False,False))
    assert current.size()==toward_circle.size()==0 and current.sig(False,False)==sigs[-1]
    for move, sig in zip(reversed(target_moves),reversed(sigs[:-1]),strict=True):
        if move[0]=="r3":
            for c in current.crossings():
                for side in (0,1):
                    if not current.hasR3(c,side):
                        continue
                    next_move = ["r3",c.index(),side]
                    trial = regina.Link(current)
                    apply_move(trial,next_move)
                    if trial.sig(False,False)==sig:
                        current = trial
                        break
                else:
                    continue
                break
            else:
                raise ValueError("Missing inverse triangle")
        else:
            current,next_move = SMALL["append_inverse"](current,move[0],sig)
        moves.append(next_move)
    record = atlas.check({"kind":"path","start":"W3-4","target":labelled(current),"moves":moves,
                          "credit":"Geometric Tree Search project, archived source and new unmarked target search"})
    states,moves = atlas.trace(record)
    pilot = json.loads((HERE.parent/"grid-exchange/knotinfo-pilot.json").read_bytes())
    source_pd = next(k["pd"] for k in pilot["cases"] if k["name"]=="8_18")
    assert states[0].sig(False,False)==regina.Link.fromPD(source_pd).sig(False,False)
    assert states[-1].sig(False,False)==reference.sig(False,False) and record["switches"]==3
    switch_steps = [i+1 for i,move in enumerate(moves) if move[0]=="switch"]
    switch_sizes = [states[i-1].size() for i in switch_steps]
    assert switch_sizes==[8,8,10]
    stored_path = HERE/"moon-family-path.json"
    metadata = {"record":record,"target":REFERENCE,"targetPD":reference.pdData(),"sourceSeed":seed["id"],
                "unknotStep":join,"targetToUnknot":target_moves,"targetSearch":experiment,
                "signedTargetSignature":reference.sig(False,False),"switchSteps":switch_steps,
                "switchCrossings":switch_sizes,"maxCrossings":max(s.size() for s in states)}
    if args.build:
        movie = path_for_trace(states,moves)
        movie["moves"] = moves
        stored_path.write_text(json.dumps({**metadata,"movie":movie},separators=(",",":"))+"\n")
    else:
        saved = json.loads(stored_path.read_bytes())
        movie = saved.pop("movie")
        assert saved == json.loads(json.dumps(metadata))
    assert movie["moves"]==moves
    for state,frame in zip(states,movie["frames"],strict=True):
        check_picture(state,movie["drawings"][frame["drawing"]],frame["flips"])
    print(record["id"],"unknot at",join,"switches",switch_steps,switch_sizes,"lattice frames",len(states),experiment["trials"])


if __name__=="__main__":
    main()
