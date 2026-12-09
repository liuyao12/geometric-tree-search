"""Verify labelled classical knot diagrams and crossing-change certificates with Regina 7.4.1."""
import argparse
from dataclasses import dataclass
import hashlib
import json
from pathlib import Path
import re
import sys
from urllib.parse import urlsplit

import regina

MAX_BYTES = 65_536
MAX_CROSSINGS = 96
MAX_MOVES = 512
MAX_EXPANDED = 2048
FIELDS = {"kind", "start", "credit", "moves", "source", "target"}
EDGE_ID = re.compile(r"edge-[0-9a-f]{64}\Z")


class Invalid(ValueError):
    """The data does not establish the proposed certificate."""


def require(condition, message):
    if not condition:
        raise Invalid(message)


def digest(data):
    encoded = json.dumps(data, separators=(",", ":"), sort_keys=True, ensure_ascii=True)
    return hashlib.sha256(encoded.encode("ascii")).hexdigest()


def labelled(link):
    """Preserve orientation, labels, signs and strand order; forget only the traversal base point."""
    signs = [c.sign() for c in link.crossings()]
    visits = []
    if signs:
        strand = link.crossing(0).strand(1)
        for _ in range(2 * len(signs)):
            number = strand.crossing().index() + 1
            visits.append(number if strand.strand() else -number)
            strand = strand.next()
    return {"signs": signs, "visits": visits}


def knot_determinant(link):
    """Absolute determinant of a reduced Fox colouring matrix for a classical knot."""
    require(link.countComponents() == 1 and link.isClassical(), "Expected one classical knot")
    n = link.size()
    if n <= 1:
        return 1
    # Name each arc by the crossing at which its initial underpass occurs.
    # At every crossing, twice the overpassing colour equals the sum of
    # the incoming and outgoing underpassing colours. Any cofactor suffices.
    visits = labelled(link)["visits"]
    arc = next(-visit - 1 for visit in reversed(visits) if visit < 0)
    rows = [[0] * n for _ in range(n)]
    for visit in visits:
        site = abs(visit) - 1
        if visit > 0:
            rows[site][arc] += 2
        else:
            rows[site][arc] -= 1
            rows[site][site] -= 1
            arc = site
    cofactor = regina.MatrixInt([row[:-1] for row in rows[:-1]])
    return abs(int(cofactor.det().stringValue()))


def distance_bounds(start, end, switches):
    """The checked path gives the upper bound. Distinct determinants exclude zero."""
    require(type(switches) is int and switches >= 0, "Invalid number of crossing changes")
    first, last = knot_determinant(start), knot_determinant(end)
    lower = int(first != last)
    require(lower <= switches, "A zero-switch path must preserve the knot determinant")
    return {"lower": lower, "upper": switches, "source_determinant": str(first),
            "target_determinant": str(last)}


def braid_diagram(n, word):
    require(type(n) is int and 1 <= n <= MAX_CROSSINGS + 1, "Invalid braid strand count")
    require(type(word) is list and len(word) <= MAX_CROSSINGS, "Invalid braid word length")
    positions = list(range(n))
    paths = [[] for _ in positions]
    signs = []
    for label, generator in enumerate(word, 1):
        require(type(generator) is int and 0 < abs(generator) < n, "Invalid braid generator")
        i = abs(generator) - 1
        sign = 1 if generator > 0 else -1
        signs.append(sign)
        paths[positions[i]].append(sign * label)
        paths[positions[i + 1]].append(-sign * label)
        positions[i], positions[i + 1] = positions[i + 1], positions[i]
    visits = []
    visited = set()
    strand = 0
    while strand not in visited:
        visited.add(strand)
        visits.extend(paths[strand])
        strand = positions.index(strand)
    require(len(visited) == n, "The braid closure must have exactly one component")
    return regina.Link.fromData(signs, [visits])


def signed_diagram(spec):
    signs, visits = spec["signs"], spec["visits"]
    require(type(signs) is list and len(signs) <= MAX_CROSSINGS and
            all(type(s) is int and s in (-1, 1) for s in signs), "Invalid crossing signs")
    n = len(signs)
    require(type(visits) is list and len(visits) == 2*n and all(type(i) is int for i in visits)
            and set(visits) == set(range(-n, 0)) | set(range(1, n+1)),
            "The oriented traversal must visit each upper and lower strand exactly once")
    link = regina.Link.fromData(signs, [visits])
    require(link.isClassical(), "The signed diagram is not planar")
    return link


def apply_move(link, move):
    require(type(move) is list and len(move) >= 2 and type(move[0]) is str,
            "Expected a move array")
    op, *args = move
    require(all(type(x) is int for x in args), "Move coordinates must be integers")
    i, *rest = args
    require(0 <= i < link.size() or (i == -1 and link.size() == 0 and op == "r1up"),
            "Crossing index is out of range")
    crossing = link.crossing(i) if i >= 0 else None
    if op == "switch" and not rest:
        link.change(crossing)
        return
    if op in ("r1", "r2") and not rest:
        legal = getattr(link, op)(crossing)
    elif op == "r3" and len(rest) == 1 and rest[0] in (0, 1):
        legal = link.r3(crossing, rest[0])
    elif op == "r1up" and len(rest) == 3:
        strand, side, sign = rest
        require(strand in (0, 1) and side in (0, 1) and sign in (-1, 1),
                "Invalid curl insertion coordinates")
        require(i >= 0 or strand == 0, "Use strand 0 on the crossing-free circle")
        require(link.size() < MAX_CROSSINGS, "Crossing limit exceeded")
        arc = crossing.strand(strand) if crossing is not None else link.component(0)
        legal = link.r1(arc, side, sign)
    elif op == "r2up" and len(rest) == 5:
        strand, side, j, other_strand, other_side = rest
        require(all(x in (0, 1) for x in (strand, side, other_strand, other_side))
                and 0 <= j < link.size(), "Invalid bigon insertion coordinates")
        require(link.size() + 2 <= MAX_CROSSINGS, "Crossing limit exceeded")
        legal = link.r2(crossing.strand(strand), side, link.crossing(j).strand(other_strand), other_side)
    else:
        raise Invalid("Unknown move or invalid arguments")
    require(legal, "Illegal Reidemeister move")


@dataclass
class Verified:
    record: dict
    primitive: list
    start: regina.Link
    end: regina.Link


class Atlas:
    def __init__(self, catalog, accepted_by_id=None):
        self.knots = {row["id"]: row for row in catalog["knots"]}
        self.edges = dict(accepted_by_id or {})
        self.edges.update({row["id"]: row for row in catalog.get("edges", [])})
        self.cache = {}

    def _edge(self, key, chain, checked):
        require(type(key) is str and EDGE_ID.fullmatch(key), "Invalid edge identifier")
        if key not in self.cache:
            require(key not in chain and len(chain) < 32, "Cyclic or too deeply nested edge reference")
            require(key in self.edges and self.edges[key].get("kind") == "edge", "Unknown published edge")
            checked.add(key)
            require(len(checked) <= MAX_MOVES, "Dependency limit exceeded")
            raw = {k: v for k, v in self.edges[key].items() if k in FIELDS}
            result = self._run(raw, chain | {key}, checked)
            require(result.record["id"] == key, "Stored edge identifier disagrees with its replay")
            self.cache[key] = result
        return self.cache[key]

    def _diagram(self, spec, chain, checked, dependencies):
        if isinstance(spec, str):
            if spec == "unknot":
                return regina.Link.fromData([], [[]])
            if spec.startswith("after:"):
                key = spec[6:]
                edge = self._edge(key, chain, checked)
                dependencies.add(key)
                return regina.Link(edge.end)
            require(spec in self.knots, "Unknown source knot or diagram")
            q = self.knots[spec]["q"]
            return braid_diagram(3, [1, -2] * q)
        require(type(spec) is dict, "Expected a knot key, closed braid, or signed diagram")
        if set(spec) == {"strands", "braid"}:
            return braid_diagram(spec["strands"], spec["braid"])
        require(set(spec) == {"signs", "visits"}, "Unknown diagram format")
        return signed_diagram(spec)

    def _run(self, raw, chain, checked):
        require(type(raw) is dict and not (set(raw) - FIELDS), "Unknown contribution fields")
        require({"start", "kind", "credit", "moves"} <= set(raw), "Missing kind, start, credit or moves")
        kind = raw["kind"]
        require(kind in ("edge", "proof", "path"), "Expected edge, proof or path")
        if kind == "path":
            require("target" in raw, "A knot-to-knot path needs an explicit target")
        credit = raw["credit"]
        require(type(credit) is str and credit.strip() and len(credit) <= 160 and
                all(c.isprintable() for c in credit), "Supply a printable contributor credit (up to 160 characters)")
        if "source" in raw:
            s = raw["source"]
            require(type(s) is str and len(s) <= 1024 and s.startswith("https://")
                    and all(c.isprintable() and not c.isspace() for c in s), "Source must be an HTTPS URL")
            try:
                host = urlsplit(s).hostname
            except ValueError as exc:
                raise Invalid("Invalid source URL") from exc
            require(host, "Invalid source URL")
        moves = raw["moves"]
        minimum = 0 if kind == "path" else 1
        require(type(moves) is list and minimum <= len(moves) <= MAX_MOVES,
                f"Supply {minimum} to {MAX_MOVES} moves")
        dependencies = set()
        start = self._diagram(raw["start"], chain, checked, dependencies)
        current = regina.Link(start)
        primitive = []
        for step, move in enumerate(moves, 1):
            try:
                if isinstance(move, list) and move[:1] == ["use"]:
                    require(len(move) == 2, "Use takes a single edge identifier")
                    edge = self._edge(move[1], chain, checked)
                    require(labelled(current) == labelled(edge.start), "Edge requires a different labelled source diagram")
                    dependencies.add(move[1])
                    require(len(primitive) + len(edge.primitive) <= MAX_EXPANDED, "Expanded move limit exceeded")
                    primitive.extend(edge.primitive)
                    current = regina.Link(edge.end)
                else:
                    require(len(primitive) < MAX_EXPANDED, "Expanded move limit exceeded")
                    apply_move(current, move)
                    primitive.append(move)
            except Invalid as exc:
                raise Invalid(f"Move {step}: {exc}") from exc
        switches = sum(move[0] == "switch" for move in primitive)
        if kind == "edge":
            require(switches == 1, "A reusable edge must contain exactly one crossing change")
        elif kind == "proof":
            require(current.size() == 0 and current.countComponents() == 1, "Proof must end at one crossing-free circle")
        if "target" in raw:
            target = self._diagram(raw["target"], chain, checked, dependencies)
            require(labelled(target) == labelled(current), "Claimed target differs from the resulting labelled diagram")
        source_state = "diagram-" + digest(labelled(start))
        record = dict(raw, credit=credit.strip(), switches=switches, source_state=source_state,
                      target_state="diagram-" + digest(labelled(current)), target_diagram=labelled(current),
                      dependencies=sorted(dependencies))
        record["id"] = kind + "-" + digest(["witness-atlas/v1", source_state, primitive])
        return Verified(record, primitive, start, current)

    def check(self, raw, *, with_distance=False):
        """Strict raw submission in; normalized, content-addressed record out."""
        result = self._run(raw, set(), set())
        record = result.record
        if with_distance or record["kind"] == "path":
            record["distance"] = distance_bounds(result.start, result.end, record["switches"])
        return record

    def trace(self, record):
        """Expand checked references into independent source/after snapshots and primitive moves."""
        require(type(record) is dict, "Expected a record")
        result = self._run({k: v for k, v in record.items() if k in FIELDS}, set(), set())
        current = regina.Link(result.start)
        states = [regina.Link(current)]
        for move in result.primitive:
            apply_move(current, move)
            states.append(regina.Link(current))
        require(labelled(current) == labelled(result.end), "Trace differs from the checked endpoint")
        return states, result.primitive


def main():
    root = Path(__file__).resolve().parent
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--catalog", type=Path, default=root / "catalog.json")
    parser.add_argument("--check", type=Path)
    parser.add_argument("--accepted", type=Path, help="JSON mapping of published edge IDs to records")
    args = parser.parse_args()
    catalog = json.loads(args.catalog.read_text())
    accepted = json.loads(args.accepted.read_text()) if args.accepted else None
    atlas = Atlas(catalog, accepted)
    if args.check:
        require(args.check.stat().st_size <= MAX_BYTES, "Contribution exceeds 64 KiB")
        print(json.dumps(atlas.check(json.loads(args.check.read_bytes()), with_distance=True), ensure_ascii=False))
    else:
        for proof in catalog["proofs"]:
            result = atlas.check({k: v for k, v in proof.items() if k in FIELDS})
            require(result["id"] == proof["content_id"] and result["switches"] == proof["switches"],
                    "Seed proof digest or cost mismatch")
        for edge in catalog["edges"]:
            require(atlas.check({k: v for k, v in edge.items() if k in FIELDS}) == edge, "Seed edge changed")
        print(f"Verified {len(catalog['proofs'])} seed proofs and {len(catalog['edges'])} reusable edges.")


if __name__ == "__main__":
    try:
        main()
    except (ValueError, OSError, RecursionError, RuntimeError) as exc:
        sys.exit(f"Invalid certificate: {exc}")
