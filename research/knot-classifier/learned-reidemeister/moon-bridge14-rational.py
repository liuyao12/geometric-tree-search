"""Search for a path through a trefoil followed by two rational-tangle switches.

Reproduce with Python 3.10+ (standard library). The bound is on the determinant
of the middle rational knot. There is no independent limit on twist-word length.
A fraction corresponds to a numerator closure in the convention of Regina.
"""
import argparse
from math import gcd
import json
from pathlib import Path


def label(p, q):
    """Schubert class of an unoriented two-bridge knot, retaining chirality."""
    if p < 0:
        p, q = -p, -q
    if p == 1:
        return (1, 0)
    return p, min(q % p, pow(q, -1, p))


def neighbours(p, q, bound):
    """All changed knot types represented by one conjugate of a double twist."""
    original = label(p, q)
    for z in {q % p, pow(q, -1, p)}:
        for a in range(1, (bound + p) // 2 + 1):
            max_k = (bound + p) // (2 * a)
            first = -max_k + (a*z + max_k) % p
            for k in range(first, max_k + 1, p):
                if k == 0:
                    continue
                b = (a*z - k) // p
                if gcd(a, b) != 1:
                    continue
                for sign in (-1, 1):
                    num = p + 2*sign*a*k
                    if abs(num) > bound:
                        continue
                    dest = label(num, z + 2*sign*b*k)
                    if dest != original:
                        yield dest


def small_check():
    # Separate enumeration directly over axes, independent of the k congruence.
    bound = 53
    for p, q in [(3, 1), (3, 2), (5, 2), (17, 4), (29, 12)]:
        direct = set()
        for z in {q, pow(q, -1, p)}:
            for a in range(1, (bound + p)//2 + 1):
                # If |p+2eak|<=bound, |k|<= (bound+p)/(2a); k=az-bp.
                bmax = (abs(a*z) + (bound+p)//(2*a))//p
                for b in range(-bmax, bmax+1):
                    if gcd(a,b) != 1:
                        continue
                    for e in (-1,1):
                        h = 2*e*(a*z-b*p)
                        if abs(p+a*h) <= bound:
                            direct.add(label(p+a*h, z+b*h))
        direct.discard(label(p,q))
        if set(neighbours(p,q,bound)) != direct:
            raise ArithmeticError("Rational twist enumerations disagree")
    if (1,0) not in set(neighbours(3,1,5)) & set(neighbours(5,2,5)):
        raise ArithmeticError("The trefoil to figure-eight path via the unknot must survive")


def search(bound):
    small_check()
    targets = {"8_3":(17,4), "8_12":(29,12)}
    # Pack each (p,q) in one integer. 0 <= q < p <= bound.
    def packed(pair):
        return pair[0]*(bound+1) + pair[1]
    target_sets = {name:{packed(pair) for pair in neighbours(*v,bound)} for name,v in targets.items()}
    shared = {name:set() for name in targets}
    direct = set()
    for q in [1,2]:
        for pair in neighbours(3,q,bound):
            vertex = packed(pair)
            for name,options in target_sets.items():
                if vertex in options:
                    shared[name].add(pair)
                if pair == label(*targets[name]):
                    direct.add(name)
    return {"middleDeterminantLimit":bound, "trefoilSlopes":[[3,1],[3,2]],
            "controlCommonNeighbour":[1,0], "directTrefoilTargets":sorted(direct),
            "targets":{name:{"slope":list(targets[name]),"distinctChangedNeighbours":len(options),
                             "sharedWithEitherTrefoil":sorted(map(list,shared[name]))}
                       for name,options in target_sets.items()}}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--limit", type=int, default=1000001)
    parser.add_argument("--check", action="store_true")
    options = parser.parse_args()
    if options.limit < 29:
        parser.error("Use a determinant limit of at least 29")
    result = search(options.limit)
    if options.check:
        expected = Path(__file__).with_suffix(".json")
        if json.loads(expected.read_text()) != result:
            raise ValueError("Published rational-tangle search differs")
    else:
        print(json.dumps(result, indent=2))
