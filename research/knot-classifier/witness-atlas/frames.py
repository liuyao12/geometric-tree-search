"""Draw and check signed lattice pictures for an atlas witness (Regina 7.4.1, Spherogram 2.4.1).

path_for_trace(links, moves) consumes the ordered snapshots returned by Atlas.trace().
Running the module rebuilds the shared drawing index from the public catalogue.
"""
import argparse
import json
from pathlib import Path
import runpy
import sys

HERE = Path(__file__).resolve().parent
KNOTS = HERE.parent
sys.path.insert(0, str(KNOTS / "diagram-size-paper"))
polygon = runpy.run_path(str(KNOTS / "diagram-size-paper/make-grids.py"))["polygon"]
check_picture = runpy.run_path(str(KNOTS / "learned-reidemeister/weaving-moves-check.py"))["check_picture"]


class Drawings:
    def __init__(self):
        self.pictures = []
        self.by_encoding = {}

    def register(self, link):
        encoding = link.tightEncoding()
        if encoding not in self.by_encoding:
            if link.countComponents() != 1:
                raise ValueError("The lattice drawing requires one knot component")
            if link.size():
                corners, crossings = polygon(link, [])
                points = [None] * link.size()
                for (x, y), (direction, index) in crossings.items():
                    points[index] = [x, y, direction]
            else:
                corners = [(0, 0), (1, 0), (1, 1), (0, 1)]
                points = []
            self.by_encoding[encoding] = len(self.pictures)
            self.pictures.append({"corners": corners, "crossings": points})
        return self.by_encoding[encoding]

    def frames(self, links, moves):
        if len(links) != len(moves) + 1:
            raise ValueError("The trace needs one source and one diagram after each move")
        index = self.register(links[0])
        check_picture(links[0], self.pictures[index])
        result = [{"drawing": index, "flips": []}]
        flipped = set()
        for move, after in zip(moves, links[1:]):
            if move[0] == "switch":
                flipped.symmetric_difference_update([move[1]])
            else:
                index = self.register(after)
                flipped.clear()
            check_picture(after, self.pictures[index], flipped)
            result.append({"drawing": index, "flips": sorted(flipped)})
        return result


def path_for_trace(links, moves):
    pool = Drawings()
    frames = pool.frames(links, moves)
    return {"drawings": pool.pictures, "frames": frames}


def generate(catalog_path, destination):
    from verify import Atlas

    catalog = json.loads(catalog_path.read_text())
    atlas = Atlas(catalog)
    drawings = Drawings()
    paths = {}
    for record in sorted(catalog["proofs"], key=lambda item: item["id"]):
        links, moves = atlas.trace(record)
        paths[record["id"]] = drawings.frames(links, moves)
    for edge in catalog["edges"]:
        links, moves = atlas.trace(edge)
        paths[edge["id"]] = drawings.frames(links, moves)
    if not paths:
        raise ValueError("No source records")
    destination.write_text(json.dumps({"drawings": drawings.pictures, "paths": paths}, separators=(",", ":")) + "\n")
    print(f"Verified {len(paths)} paths and {len(drawings.pictures)} signed lattice drawings.")


if __name__ == "__main__":
    if not __debug__:
        raise RuntimeError("The lattice verification routines require Python assertions")
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--catalog", type=Path, default=HERE / "catalog.json")
    parser.add_argument("--output", type=Path, default=HERE / "frames.json")
    args = parser.parse_args()
    generate(args.catalog, args.output)
