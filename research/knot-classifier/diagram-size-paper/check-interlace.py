"""Compare the all-mask interlacement kernel with Regina's exact Jones polynomial.

Usage: python check-interlace.py PLANTRI COMPILED_LIBRARY OUTPUT.json
Use plantri 5.8 and Regina 7.4.1 to reproduce the published sample.
"""
import argparse
import ctypes
import hashlib
from importlib.metadata import version
import json
from pathlib import Path
import struct
import subprocess

import regina


PRIME = 65537
SMALL_SHADOWS = {3: 1, 4: 1, 5: 2, 6: 3, 7: 10, 8: 27}
SAMPLE_SIZES = (12, 13, 14, 15, 16)
INTS = ctypes.POINTER(ctypes.c_int)


def masks_for(word, base_mask, exhaustive):
    full = (1 << (len(word) // 2)) - 1
    if exhaustive:
        return range(full + 1)
    chosen = {0, full, base_mask, full ^ base_mask}
    for index in range(32):
        digest = hashlib.sha256(bytes(word) + bytes([index])).digest()
        chosen.add(int.from_bytes(digest[:4], "little") & full)
    return sorted(chosen)


def verify_shadow(kernel, base, parameters, exhaustive, checked):
    n = base.size()
    word = [abs(v)-1 for v in base.gaussData()]
    base_mask = sum((c.sign() < 0) << c.index() for c in base.crossings())
    signs = masks_for(word, base_mask, exhaustive)
    gauss = (ctypes.c_int * (2*n))(*word)
    results = {}
    for A in parameters:
        table = (ctypes.c_int * (1 << n))()
        if not kernel(n, gauss, A, table):
            raise ValueError(f"Kernel rejected a plantri word at {n} crossings")
        results[A] = table
    checked.update(bytes(word))
    for mask in signs:
        knot = regina.Link(base)
        for i in range(n):
            if (base_mask ^ mask) & (1 << i):
                knot.change(knot.crossing(i))
        poly = knot.jones()
        terms = [(e, int(str(poly[e]))) for e in range(poly.minExp(), poly.maxExp()+1)]
        for A in parameters:
            # Regina's variable is sqrt(t), hence its e-th power evaluates at A^(-2e).
            expected = sum(c * pow(A, -2*e, PRIME) for e, c in terms) % PRIME
            actual = results[A][mask]
            if actual != expected:
                raise ValueError(f"n={n} word={word} mask={mask} A={A}: {actual} != {expected}")
            checked.update(struct.pack(">III", mask, A, expected))
    return len(signs)


def check_size(plantri, kernel, n):
    exhaustive = n in SMALL_SHADOWS
    parameters = [3]
    if n <= 5:
        parameters += [1, 256, 65536]  # includes A^2 = -1 and A - A^(-1) = 0
    if not exhaustive:
        parameters += [217, 256]
    args = ["-qdc2m2a", str(n+2)]
    if n >= 13:
        args.append("0/64")
    digest = hashlib.sha256()
    shadows = assignments = 0
    with subprocess.Popen([plantri, *args], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL) as process:
        try:
            for line in process.stdout:
                size, code = line.decode("ascii").split()
                if int(size) != n:
                    raise ValueError(f"Unexpected map size {size}")
                graph = regina.ModelLinkGraph.fromPlantri(code)
                if graph.countTraversals() != 1:
                    continue
                shadows += 1
                assignments += verify_shadow(kernel, graph.generateAnyLink(), parameters, exhaustive, digest)
                if not exhaustive and shadows == 4:
                    break
            if exhaustive and process.wait() != 0:
                raise RuntimeError(f"plantri failed at {n} crossings")
        finally:
            if process.poll() is None:
                process.terminate()
    if shadows != SMALL_SHADOWS.get(n, 4):
        raise ValueError(f"Unexpected shadow count at {n} crossings: {shadows}")
    return {"crossings": n, "exhaustive": exhaustive, "plantriArgs": args, "shadows": shadows,
            "negativeSignMasks": assignments, "fieldParametersA": parameters,
            "residueComparisons": assignments*len(parameters), "checkedValuesSha256": digest.hexdigest()}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("plantri")
    parser.add_argument("library", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    kernel = ctypes.CDLL(str(args.library.resolve())).interlace_jones
    kernel.argtypes = [ctypes.c_int, INTS, ctypes.c_int, INTS]
    kernel.restype = ctypes.c_int
    out = (ctypes.c_int * 2)()
    if kernel(0, None, 3, out) != 1 or out[0] != 1:
        raise ValueError("The empty diagram must have Jones value one")
    bad_word = (ctypes.c_int * 2)(0, 1)
    if kernel(1, bad_word, 3, out) or kernel(1, None, 3, out) or kernel(0, None, PRIME, out):
        raise ValueError("An invalid kernel input was accepted")
    rows = [check_size(args.plantri, kernel, n) for n in [*SMALL_SHADOWS, *SAMPLE_SIZES]]
    report = {"prime": PRIME, "reginaVersion": version("regina"), "cases": rows,
              "exhaustiveMasks": sum(r["negativeSignMasks"] for r in rows if r["exhaustive"]),
              "largerMasks": sum(r["negativeSignMasks"] for r in rows if not r["exhaustive"]),
              "residueComparisons": sum(r["residueComparisons"] for r in rows)}
    if report["exhaustiveMasks"] != 8472:
        raise ValueError("The small exhaustive check is incomplete")
    args.output.write_text(json.dumps(report, indent=2) + "\n")
    print(f"Regina matched all {report['residueComparisons']} evaluations on "
          f"{report['exhaustiveMasks']} exhaustive and {report['largerMasks']} sampled masks.")


if __name__ == "__main__":
    main()
