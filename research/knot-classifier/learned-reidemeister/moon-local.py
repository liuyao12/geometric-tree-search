"""Cross-check local Alexander obstructions and the associated signed upper paths.

Run python3 moon-local.py --check in the extracted packet with Regina, Spherogram
and SymPy. Without --check this writes moon-local.json. This test only searches
linear residue roots. Absence of a certificate implies nothing about distance.
"""
import argparse
from functools import lru_cache
import json
from pathlib import Path
import runpy

import regina
from spherogram import Link
import sympy as s

HERE = Path(__file__).resolve().parent
z, t = s.symbols("z t")
read = lambda path: json.loads(path.read_bytes())
E = runpy.run_path(str(HERE / "moon-gcts.py"))
A = runpy.run_path(str(HERE / "moon-audit/audit.py"))
cases = read(E["PILOT"])["cases"]


def alexander(pd):
    v = s.Matrix(Link(pd).seifert_matrix())
    d = s.Poly((t*v-v.T).det(method="domain-ge"), t)
    n = v.rows//2
    f, a, b = d.nth(n), 2, z
    for i in range(1, n+1):
        f += d.nth(n+i)*b
        a, b = b, (z*b-a).expand()
    f = s.Poly(f, z)
    # Independent PD calculation, including the sign and monomial normalization.
    h = regina.Link.fromPD(pd).alexander()
    coeff = [int(str(h[i])) for i in range(h.degree()+1)]
    assert f.eval(2) == 1 and abs(sum(coeff)) == 1 and 2*f.degree() == h.degree()
    assert s.expand(t**f.degree()*f.as_expr().subs(z, t+1/t)) == sum(coeff)*sum(c*t**i for i,c in enumerate(coeff))
    return f


primes = {"0_1": s.Poly(1,z)}
primes.update({c["name"]: alexander(c["pd"]) for c in cases})


@lru_cache(None)
def poly(k):
    return s.prod(primes[x.rstrip("*")] for x in k.split("#"))


@lru_cache(None)
def certificate(f,g):
    resultant = abs(int(f.resultant(g)))
    if not resultant:
        return None
    for p, depth in sorted(s.factorint(resultant).items()):
        common = f.set_modulus(p).gcd(g.set_modulus(p))
        for root in sorted(int(x)%p for x in common.ground_roots()):
            if p == 2:
                if root != 1:
                    continue
            elif pow(root*root-4,(p-1)//2,p) != p-1:
                continue
            for side, (a,b) in enumerate(((f,g),(g,f))):
                slope = int(a.diff().eval(root))%p
                if not slope:
                    continue
                x, modulus = root, p
                for order in range(1, depth+1):
                    x += modulus*((-int(a.eval(x))//modulus*pow(slope,-1,p))%p)
                    modulus *= p
                    assert a.eval(x)%modulus == 0
                    residue = int(b.eval(x))%modulus
                    if residue:
                        assert residue%(modulus//p) == 0
                        if order%2:
                            return dict(p=p, root=root, simpleSide=side, slope=slope,
                                        lift=x, modulus=modulus, other=residue, order=order)
                        break


def run():
    rows = read(HERE/"moon-table.json")
    earlier = {tuple(r["pair"]): r["bounds"] for r in read(HERE/"moon-colouring.json")["improved"]}
    graphs = {name:read(HERE/(name+".json"))["edges"] for name in
              ["moon-gcts-witnesses","moon-gcts-fixed-lifts","moon-gcts-prime11"]}
    used, improved = {}, []
    controls = 0
    for name, edges in graphs.items():
        for e in edges:
            if e["cost"] == 1:
                f,g = (poly(A["decode_gcts"](k)) for k in e["endpoints"])
                assert certificate(f,g) is None
                controls += 1
    for row in rows:
        names = row["moon"]
        bounds = earlier.get(tuple(names),row["best"])
        if row["disputed"] or bounds[0] != 1:
            continue
        f, g = map(poly,names)
        c = certificate(f,g)
        if not c:
            continue
        assert bounds[1] >= 2 and row["witnessUpper"] == bounds[1]
        for v in row["variants"]:
            assert sorted(str(poly(x)) for x in v["pd"]) == sorted([str(f),str(g)])
            path = v["path"]
            assert A["pair"](path[0][0],path[-1][1]) == A["pair"](*v["pd"])
            assert all(l[1]==r[0] for l,r in zip(path,path[1:]))
            cost = 0
            for a,b,tag,i in path:
                edge = graphs[tag][i]
                assert A["pair"](a,b) == A["pair"](*map(A["decode_gcts"],edge["endpoints"]))
                used[tag,i] = edge
                cost += edge["cost"]
            assert cost == v["cost"] == bounds[1]
        improved.append(dict(pair=names, before=bounds, bounds=[2,bounds[1]], certificate=c,
                             polynomials=[list(map(int,h.all_coeffs())) for h in (f,g)],
                             paths=[v["path"] for v in row["variants"]]))
    E["verify"]({"edges":list(used.values())}, cases)
    return dict(primeDiagrams=len(cases),rows=len(rows),oneSwitchControls=controls,
                distinctEdgesReplayed=len(used),exact=sum(r["bounds"][1]==2 for r in improved),
                improved=improved)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check",action="store_true")
    args = parser.parse_args()
    if not __debug__:
        parser.error("Assertions must be enabled")
    result = run()
    output = HERE/"moon-local.json"
    if args.check:
        assert result == read(output)
    else:
        output.write_text(json.dumps(result,indent=2)+"\n")
    print({**result,"improved":len(result["improved"])})
