"""Rebuild the pairwise distance certificates and the two-braid example for the atlas."""
import json
from pathlib import Path

from frames import path_for_trace
from verify import Atlas, FIELDS, braid_diagram, knot_determinant


ROOT = Path(__file__).resolve().parent


def build(catalog):
    atlas = Atlas(catalog)
    knots = {}
    for knot in catalog["knots"]:
        link = braid_diagram(3, [1, -2] * knot["q"])
        knots[knot["id"]] = str(knot_determinant(link))

    edges = {}
    for edge in catalog["edges"]:
        raw = {key: value for key, value in edge.items() if key in FIELDS}
        checked = atlas.check(raw, with_distance=True)
        if checked["id"] != edge["id"]:
            raise ValueError(f"Seed edge ID mismatch for {edge['id']}")
        edges[checked["id"]] = checked["distance"]

    raw = {"kind": "path", "start": {"strands": 2, "braid": [1] * 5},
           "target": {"strands": 2, "braid": [1] * 3},
           "moves": [["switch", 0], ["r2", 0]], "credit": "Geometric Tree Search project"}
    example = atlas.check(raw, with_distance=True)
    states, moves = atlas.trace(example)
    movie = path_for_trace(states, moves)
    movie["moves"] = moves
    return {"knots": knots, "edges": edges, "example": {"record": example, "movie": movie}}


if __name__ == "__main__":
    distances = build(json.loads((ROOT / "catalog.json").read_text()))
    (ROOT / "distances.json").write_text(json.dumps(distances, indent=2) + "\n")
