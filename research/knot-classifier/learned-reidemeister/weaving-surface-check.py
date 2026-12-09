"""Check the middle-column smoothing on signed diagrams. Requires Regina 7.4.1."""
from math import gcd
from pathlib import Path
import runpy

import regina

standard_weave = runpy.run_path(str(Path(__file__).with_name("weaving-shadow-check.py")))["weave"]


def closure(strands, generators):
    """Trace every component of a braid, including crossing-free components."""
    positions = list(range(strands))
    visits = [[] for _ in positions]
    signs = []
    for site, generator in enumerate(generators, 1):
        left = abs(generator) - 1
        right = left + 1
        sign = 1 if generator > 0 else -1
        signs.append(sign)
        visits[positions[left]].append(site * sign)
        visits[positions[right]].append(-site * sign)
        positions[left], positions[right] = positions[right], positions[left]
    ends = {start: end for end, start in enumerate(positions)}
    seen = set()
    components = []
    for start in range(strands):
        if start in seen:
            continue
        component = []
        i = start
        while i not in seen:
            seen.add(i)
            component.extend(visits[i])
            i = ends[i]
        components.append(component)
    return regina.Link.fromData(signs, components)


def check(p, q):
    m = (p - 1) // 2
    row = [i if i % 2 else -i for i in range(1, p)]
    smoothed = standard_weave(p, q)
    sites = [t * (p - 1) + i for t in range(q - 1) for i in (m - 1, m)]
    for site in reversed(sites):
        smoothed.resolve(smoothed.crossing(site))
    alpha = row[:m-1] * q + [row[m-1]]
    partner = [-(1 if g > 0 else -1) * (p - abs(g)) for g in reversed(alpha)]
    factored = closure(p, alpha + partner)
    assert smoothed.sig(False) == factored.sig(False), (p, q, "signed diagram")
    assert smoothed.countComponents() == 2 * gcd(m, q) - 1
    left = closure(m + 1, alpha)
    right = regina.Link(left)
    right.reflect()
    assert smoothed.jones() == left.jones() * right.jones(), (p, q, "marked sum")


if __name__ == "__main__":
    cases = [(p, q) for p in range(3, 16, 2) for q in range(2, 7) if gcd(p, q) == 1]
    for p, q in cases:
        check(p, q)
    a, b = 0, 1
    for p in range(1, 22):
        if p >= 3 and p % 2:
            poly = standard_weave(p, 2).alexander()
            det = abs(sum((-1)**i * int(str(poly[i])) for i in range(poly.degree() + 1)))
            assert det == b, (p, det, b)
        a, b = b, 2*b + a
    print(f"Checked {len(cases)} signed smoothed closures and ten two-row determinants.")
