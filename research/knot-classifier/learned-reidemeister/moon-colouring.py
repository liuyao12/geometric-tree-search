"""Replay finite-field lower bounds against the frozen Moon table and GCTS paths."""
import argparse
import json
from functools import lru_cache
from pathlib import Path

import regina
from spherogram import Link

HERE = Path(__file__).resolve().parent
PRIMES = (3, 5, 7, 11, 13, 17, 19, 23, 29, 31)


def nullity(rows, p):
    rows = [[int(x) % p for x in row] for row in rows]
    rank = 0
    for col in range(len(rows)):
        pivot = next((i for i in range(rank, len(rows)) if rows[i][col]), None)
        if pivot is None:
            continue
        rows[rank], rows[pivot] = rows[pivot], rows[rank]
        row = rows[rank]
        inverse = pow(row[col], -1, p)
        for i in range(rank + 1, len(rows)):
            factor = rows[i][col] * inverse % p
            if factor:
                rows[i][col:] = [(a - factor*b) % p for a,b in zip(rows[i][col:], row[col:])]
        rank += 1
    return len(rows) - rank


def diagram_nullity(knot, p, t):
    """Colour the arcs between successive underpasses. Remove the constant-colour dimension."""
    n = knot.size()
    if not n:
        return 0
    word = knot.gaussData()
    incoming = -next(v for v in reversed(word) if v < 0) - 1
    over, before = [None]*n, [None]*n
    for visit in word:
        site = abs(visit)-1
        if visit > 0:
            over[site] = incoming
        else:
            before[site] = incoming
            incoming = site
    rows = [[0]*n for _ in range(n)]
    for i, row in enumerate(rows):
        weight = t if knot.crossing(i).sign() > 0 else pow(t, -1, p)
        row[i] += 1
        row[before[i]] -= weight
        row[over[i]] -= 1-weight
    return nullity(rows, p)-1


def run():
    pilot = json.loads((HERE.parent / "grid-exchange/knotinfo-pilot.json").read_text())
    moon = json.loads((HERE / "moon-table.json").read_text())
    parameters = [(p,t) for p in PRIMES for t in range(2,p)]
    primes = {"0_1": [0]*len(parameters)}
    for row in pilot["cases"]:
        v = Link(row["pd"]).seifert_matrix()
        diagram = regina.Link.fromPD(row["pd"])
        values = []
        for p,t in parameters:
            seifert = [[v[i][j]-t*v[j][i] for j in range(len(v))] for i in range(len(v))]
            value = nullity(seifert, p)
            assert value == diagram_nullity(diagram, p, t), (row["name"], p, t)
            values.append(value)
        primes[row["name"]] = values

    @lru_cache(None)
    def values(name):
        # Taking a transpose and multiplying by a unit identifies ranks at t and 1/t.
        # Reflection therefore preserves these dimensions. Connected sum is block sum.
        return tuple(map(sum, zip(*(primes[k.rstrip("*")] for k in name.split("#")))))

    def obstruction(a, b):
        m, n = values(a), values(b)
        i = max(range(len(m)), key=lambda j: abs(m[j]-n[j]))
        p,t = parameters[i]
        return {"lower": abs(m[i]-n[i]), "p": p, "t": t, "reducedNullities": [m[i], n[i]]}

    improved = []
    for row in moon:
        a,b = row["moon"]
        lower = obstruction(a,b)
        if row["disputed"] or row["best"][0] >= lower["lower"]:
            continue
        assert lower["lower"] <= row["best"][1], (row["moon"], lower, row["best"])
        improved.append({"pair": row["moon"], "previousAtlasBounds": row["best"],
                         "bounds": [lower["lower"], row["best"][1]], "certificate": lower,
                         "gctsPaths": [v["path"] for v in row["variants"]],
                         "gctsCost": row["witnessUpper"]})
    return {"method": "Reduced Alexander colouring dimension over prime fields",
            "primes": PRIMES, "parametersPerKnot": len(parameters), "primeKnotDiagrams": len(pilot["cases"]),
            "moonPairClasses": len(moon), "improved": improved,
            "exact": [r["pair"] for r in improved if r["bounds"][0] == r["bounds"][1]],
            "targetColouringBounds": {k:obstruction("8_18",k) for k in ("4_1","8_3","8_12")}}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="Compare with the published certificate file.")
    args = parser.parse_args()
    path = HERE / "moon-colouring.json"
    encoded = json.dumps(run(), indent=2) + "\n"
    if args.check:
        if encoded != path.read_text():
            raise SystemExit("Colouring certificate mismatch")
    else:
        path.write_text(encoded)
