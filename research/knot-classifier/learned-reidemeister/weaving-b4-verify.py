"""Replay a three-switch closed-four-braid certificate using integer free words.

Run with a GCTS result JSON path to check its source, crossing sites, and
target isotopy. Running without arguments checks the eleven-crossing example.
The only dependency is Python 3.
"""

import argparse
import json
from pathlib import Path


WEAVE = (1, -2)


def require(condition, message):
    if not condition:
        raise ValueError(message)


def word_of(letters, strands):
    letters = tuple(letters)
    require(all(type(g) is int and 0 < abs(g) < strands for g in letters),
            f"Invalid generator in B_{strands}: {letters}")
    return letters


def inverse(word):
    return tuple(-g for g in reversed(word))


def free_reduce(word):
    result = []
    for g in word:
        if result and result[-1] == -g:
            result.pop()
        else:
            result.append(g)
    return tuple(result)


def artin_action(word, strands):
    """Images of the free basis under the faithful Artin action of B_n."""
    images = [(i,) for i in range(1, strands + 1)]
    for g in word_of(word, strands):
        i = abs(g) - 1
        x, y = images[i:i + 2]
        if g > 0:
            images[i:i + 2] = free_reduce(x + y + inverse(x)), x
        else:
            images[i:i + 2] = y, free_reduce(inverse(y) + x + y)
    return tuple(images)


def cut(word, at):
    return word[at:] + word[:at]


def rotations(word):
    return {cut(word, i) for i in range(len(word))} if word else {()}


def replay_source(cert):
    rotation, stabilization = cert["rotation"], cert["stabilization"]
    require(type(rotation) is int and 0 <= rotation < 8, "Invalid seed rotation")
    require(type(stabilization) is int and abs(stabilization) == 3, "Invalid stabilization")
    word = cut(WEAVE * 4, rotation) + (stabilization,)
    for step in cert["steps"]:
        at = step["at"]
        require(type(at) is int and 0 <= at < len(word), "Invalid source cut")
        word = cut(word, at)
        op = step["op"]
        if op == "insert":
            take, put = 0, (step["letter"], -step["letter"])
        elif op == "cancel":
            take, put = 2, ()
        elif op == "commute":
            take, put = 2, word[1::-1]
        elif op == "relation":
            take, put = step["take"], word_of(step["put"], 4)
            require(type(take) is int and 1 <= take <= 5, "Invalid source relation length")
        else:
            raise ValueError(f"Unknown source move: {op}")
        require(take <= len(word) and artin_action(word[:take], 4) == artin_action(put, 4),
                f"Source substitution does not preserve the braid: {step}")
        word = put + word[take:]
    return word


def equal_after_cuts(left, right, strands):
    left_cuts, right_cuts = rotations(left), rotations(right)
    if left_cuts & right_cuts:
        return True
    left_actions = {artin_action(w, strands) for w in left_cuts}
    return any(artin_action(w, strands) in left_actions for w in right_cuts)


def destabilizations(word, strands):
    """Cut immediately after the crossing of the unique exterior strand."""
    for edge in (1, strands - 1):
        sites = [i for i, g in enumerate(word) if abs(g) == edge]
        if len(sites) == 1:
            smaller = cut(word, sites[0] + 1)[:-1]
            if edge == 1:
                smaller = tuple(g - (1 if g > 0 else -1) for g in smaller)
            yield smaller


def b3_key(word):
    """Cyclic word in C2 * C3, paired with the exponent sum of its lift.

    In B3 modulo its center, x = aba has order two, y = ab has order
    three, a = y^-1 x and b = x y^-1. Encode x by 0 and y by 1.
    The exponent sum distinguishes lifts since the central generator has
    exponent sum six.
    """
    syllables = {1: (-1, 0), -1: (0, 1), 2: (0, -1), -2: (1, 0)}

    def reduced(values):
        stack = []
        for s in values:
            if not stack or (stack[-1] == 0) != (s == 0):
                stack.append(s)
            else:
                previous = stack.pop()
                if s and previous == s:
                    stack.append(-s)
        return tuple(stack)

    core = reduced(s for g in word_of(word, 3) for s in syllables[g])
    while len(core) > 1 and (core[0] == 0) == (core[-1] == 0):
        core = reduced(cut(core, 1))
    exponent = sum(1 if g > 0 else -1 for g in word)
    return exponent, min(rotations(core))


def verify(witness):
    word = word_of(witness["word"], 4)
    sites = tuple(witness["sites"])
    require(replay_source(witness["certificate"]) == word, "Source certificate gave another word")
    require(all(type(i) is int and 0 <= i < len(word) for i in sites) and
            1 <= len(sites) <= 3 and len(set(sites)) == len(sites), "Invalid switch sites")
    marked = tuple(-g if i in sites else g for i, g in enumerate(word))
    path = witness["targetPath"]
    require(bool(path), "Empty target path")
    strand_count, previous = 4, marked
    for index, node in enumerate(path):
        strands = node["strands"]
        require(type(strands) is int and strands in (3, 4), "Invalid strand count")
        current = word_of(node["word"], strands)
        if index == 0:
            require(strands == 4 and current == marked, "Target path starts at another marking")
        elif strands == strand_count:
            require(equal_after_cuts(previous, current, strands), f"Invalid isotopy at node {index}")
        else:
            require(strands == strand_count - 1 and
                    any(equal_after_cuts(smaller, current, strands)
                        for smaller in destabilizations(previous, strand_count)),
                    f"Invalid destabilization at node {index}")
        strand_count, previous = strands, current
    require(strand_count == 3 and b3_key(previous) == b3_key(WEAVE * 2),
            "Target does not certify the figure-eight braid conjugacy class")
    return {"crossings": len(word), "switchSites": list(sites),
            "sourceIsotopySteps": len(witness["certificate"]["steps"]),
            "targetIsotopySteps": len(path) - 1}


def eleven_crossing_example():
    # Cut (aB)^4 C before BC, change BC to CBCb, and retain that cut.
    # Uppercase denotes inverse. The source word is CBCb(aB)^3a.
    word = (-3, -2, -3, 2) + WEAVE * 3 + (1,)
    sites = (1, 4, 7)
    marked = tuple(-g if i in sites else g for i, g in enumerate(word))
    # After switching, ABabaB represents the identity. The sole remaining
    # a is a positive left stabilization of the cyclic target (Cb)^2.
    return {"word": word, "sites": sites,
            "certificate": {"rotation": 0, "stabilization": -3,
                            "steps": [{"op": "relation", "at": 7, "take": 2,
                                       "put": [-3, -2, -3, 2]}]},
            "targetPath": [{"strands": 4, "word": marked},
                           {"strands": 4, "word": (1, -3, 2, -3, 2)},
                           {"strands": 3, "word": (-2, 1, -2, 1)}]}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("result", nargs="?", type=Path, help="GCTS result JSON")
    args = parser.parse_args()
    report = {"explicitElevenCrossingExample": verify(eleven_crossing_example())}
    if args.result:
        report["searchWitness"] = verify(json.loads(args.result.read_text())["witness"])
    print(json.dumps(report, indent=2))
