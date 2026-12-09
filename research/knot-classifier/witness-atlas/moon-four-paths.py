"""Lift the archived fifteen-crossing four-switch certificates to labelled atlas replays."""
import argparse
import json
from pathlib import Path
import runpy
from zipfile import ZipFile

import regina

from frames import check_picture, path_for_trace
from verify import Atlas, apply_move, braid_diagram, labelled


ROOT = Path(__file__).resolve().parent
TRANSPORT = runpy.run_path(str(ROOT / "moon-path.py"))
GCTS = TRANSPORT["GCTS"]
ARCHIVE = ROOT.parent / "learned-reidemeister/moon15-replay.zip"
MEMBER = "research/knot-classifier/learned-reidemeister/data/four-certificates.json"


def reduction_states(diagram, moves):
    sigs = [diagram.sig(False,False)]
    for move in moves:
        copy = regina.Link.fromSig(sigs[-1])
        apply_move(copy,move)
        sigs.append(copy.sig(False,False))
    return sigs


def generate(name, certificate, reference, atlas):
    base = regina.ModelLinkGraph.fromPlantri(certificate["code"]).generateAnyLink()
    signs = sum((c.sign() < 0) << c.index() for c in base.crossings())
    drawing = GCTS["signed"](base, signs ^ certificate["sourceMask"])
    left = reduction_states(drawing,certificate["sourceReductions"])
    switch_signatures = []
    for site in certificate["sites"]:
        apply_move(drawing,["switch",site])
        switch_signatures.append(drawing.sig(False,False))
    if sum((c.sign()<0) << c.index() for c in drawing.crossings()) != certificate["targetMask"]:
        raise ValueError("Wrong target assignment")
    right = reduction_states(drawing,certificate["targetReductions"])
    plan = [TRANSPORT["INVERSE"][m[0]] for m in reversed(certificate["sourceReductions"])]
    plan += ["switch"]*4 + [m[0] for m in certificate["targetReductions"]]
    expected = list(reversed(left)) + switch_signatures + right[1:]
    diagram = braid_diagram(3,[1,-2]*4)
    if diagram.sig(False,False) != expected[0] or reference.sig(False,False) != expected[-1]:
        raise ValueError("An oriented named endpoint differs")
    moves, switch_sites = [], []
    for operation, sig in zip(plan,expected[1:],strict=True):
        diagram, move = TRANSPORT["lift"](diagram,operation,sig)
        if operation == "switch":
            if diagram.size()!=15:
                raise ValueError("Switch is off the fifteen-crossing drawing")
            switch_sites.append(move[1])
        moves.append(move)
    if len(set(switch_sites)) != 4:
        raise ValueError("Expected four distinct sites on one projection")
    raw = dict(kind="path",start="W3-4",target=labelled(diagram),moves=moves,
               credit="Geometric Tree Search project, fifteen-crossing census")
    record = atlas.check(raw,with_distance=True)
    states, primitive = atlas.trace(record)
    if [g.sig(False,False) for g in states]!=expected or record["switches"]!=4:
        raise ValueError("Consecutive atlas frames disagree with the signed certificate")
    movie = path_for_trace(states,primitive)
    movie["moves"] = primitive
    return dict(record=record,movie=movie,namedTarget=name,targetPD=reference.pdData(),
                switchSteps=[i+1 for i,m in enumerate(moves) if m[0]=="switch"],
                switchSites=switch_sites,signedTargetSignature=expected[-1])


if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--check",action="store_true")
    p.add_argument("--certificates", type=Path, help="Use the four-certificates.json member from the published fifteen-crossing archive.")
    args=p.parse_args()
    atlas=Atlas(json.loads((ROOT/"catalog.json").read_bytes()))
    refs={r["name"]:regina.Link.fromPD(r["pd"]) for r in json.loads(GCTS["PILOT"].read_bytes())["cases"]}
    if args.certificates:
        certs = json.loads(args.certificates.read_bytes())
    else:
        with ZipFile(ARCHIVE) as archive:
            certs=json.loads(archive.read(MEMBER))
    generated=[generate(name,certs[name],refs[name],atlas) for name in ("8_3","8_12")]
    output=ROOT/"moon-four-paths.json"
    if args.check:
        for fresh,stored in zip(generated,json.loads(output.read_bytes()),strict=True):
            movie=stored.pop("movie")
            fresh.pop("movie")
            if json.loads(json.dumps(fresh))!=stored:
                raise ValueError("Published path differs from archive replay")
            states,moves=atlas.trace(stored["record"])
            if moves!=movie["moves"]:
                raise ValueError("Wrong movie moves")
            for state,frame in zip(states,movie["frames"],strict=True):
                check_picture(state,movie["drawings"][frame["drawing"]],frame["flips"])
    else:
        output.write_text(json.dumps(generated,separators=(",",":"))+"\n")
    for path in generated:
        print(path["namedTarget"],path["record"]["id"],path["switchSteps"])
