"""Replay Node's crossing lists with Regina 7.4.1, using the row formula.

Run python3 weaving-shadow-check.py weaving-shadow-results.json
after installing Regina's Python bindings.
"""
import json
import sys
from pathlib import Path

import regina


def weave(p, q):
    signs = [1 if i % 2 else -1 for t in range(q) for i in range(1, p)]
    gauss = []
    for step in range(q):
        t = step * p % q
        for i in range(1, p):
            s = t * (p - 1) + i - 1
            gauss.append((s + 1) * signs[s])
        for j in range(1, p):
            s = ((t + j) % q) * (p - 1) + p - j - 1
            gauss.append(-(s + 1) * signs[s])
    return regina.Link.fromData(signs, [gauss])


def verify(example, certificate):
    p, q = example["p"], example["q"]
    sites = certificate["switches"]
    assert len(sites) == len(set(sites)) <= (p - 1) * (q - 1) // 2
    knot = weave(p, q)
    assert knot.countComponents() == 1 and knot.size() == (p - 1) * q
    assert knot.isClassical()
    for site in sites:
        knot.change(knot.crossing(site))
    knot.simplify()
    if knot.size():
        assert knot.complement().isSolidTorus(), (p, q, sites)
    print(f"W({p},{q}) verified, {len(sites)} switches")


if __name__ == "__main__":
    results = json.loads(Path(sys.argv[1]).read_text())
    for example in results["examples"]:
        verify(example, example)
        verify(example, example["euclidean"])
