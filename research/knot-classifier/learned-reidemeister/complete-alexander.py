"""Exact arithmetic for the complete Alexander neighbor construction.

python3 complete-alexander.py 1 -1 1      # n=1, target t + t^-1 - 1
python3 complete-alexander.py --breadth 4 -1 1  # same target, breadth 4
python3 complete-alexander.py --check     # includes moon-local.json checks

The first argument n selects the nth power of the original cubic norm.
Alternatively use --breadth followed by any even breadth at least four.
Remaining arguments are c0,c1,... for c0 + sum c_i(t^i + t^-i).
Output dictionaries map exponents to coefficients. Only standard Python is needed.
This verifies algebra, not the topological realization theorem.
"""
from collections import Counter
from itertools import product
import json
from math import comb, isqrt
from pathlib import Path
import sys


def add(*terms):
    c = Counter()
    for term in terms:
        c.update(term)
    return {k:c[k] for k in sorted(c) if c[k]}


def mul(a,b):
    return add(*({i+j:x*y for j,y in b.items()} for i,x in a.items()))


one = {0:1}
bar = lambda a: {-k:v for k,v in a.items()}


def power(a,n):
    b = one
    for _ in range(n):
        b = mul(b,a)
    return b


def divide(a,b):
    # Shift both Laurent polynomials so their minimal exponents are zero.
    if not a:
        return {}
    lo = min(a)-min(b)
    q = {}
    while a:
        k = max(a)-max(b)
        assert k >= lo
        q[k],rem = divmod(a[max(a)],b[max(b)])
        assert rem == 0
        a = add(a,mul({k:-q[k]},b))
    return q


def breadth_factors(d):
    """Return F and the multiple e of bar(F) congruent to 1 modulo F."""
    if d == 2:
        f = {1:2,0:1,-1:-2}
        return f,mul({0:1,1:1,-1:-1},bar(f))
    if d == 4:
        f = {4:1,1:1,0:-1}
        return f,mul({-2:1,0:-1},mul({4:1},bar(f)))
    if d%2:
        f = {d:1,d//2:-1,0:1}
        return f,mul({i:1 for i in range(d//2+1)},mul({d:1},bar(f)))
    return tuple({2*i:v for i,v in poly.items()} for poly in breadth_factors(d//2))


def construct(n,coeff):
    if n < 1:
        raise ValueError("Use a positive n")
    f = {3:1,1:-1,0:1}
    a = mul({0:1,1:1},mul({3:1},bar(f)))
    b = mul({1:-1},f)
    assert add(a,b) == one
    e = add(*(mul({0:comb(2*n-1,i)},mul(power(a,i),power(b,2*n-1-i))) for i in range(n,2*n)))
    return matrix(power(f,n),e,6*n,coeff)


def at_breadth(width,coeff):
    if width < 4 or width%2:
        raise ValueError("Choose an even breadth of at least four")
    return matrix(*breadth_factors(width//2),width,coeff)


def matrix(f,e,width,coeff):
    if not coeff or coeff[0]+2*sum(coeff[1:]) != 1:
        raise ValueError("Use a symmetric target with Q(1)=1")
    Q = {j:c for i,c in enumerate(coeff) if c for j in {i,-i}}
    P = mul(f,bar(f))
    assert mul(bar(f),divide(e,bar(f))) == e
    v = add(one,mul({0:-1},e))
    assert mul(f,divide(v,f)) == v
    s = add(one,mul({0:-1},mul(add(one,Q),e)))
    r = add(s,mul({0:-sum(s.values())},P))
    norm = mul(r,bar(r))
    m = divide(add(Q,norm),P)
    assert P == bar(P) and sum(P.values()) == 1 and max(P)-min(P) == width
    assert abs(P[max(P)]) == (4 if width == 4 else 1)
    assert sum(r.values()) == 0 and m == bar(m) and sum(m.values()) == 1
    assert add(mul(P,m),mul({0:-1},norm)) == Q
    return dict(P=P,Q=Q,r=r,m=m)


def local_checks():
    rows = json.loads(Path(__file__).with_name('moon-local.json').read_text())['improved']
    for row in rows:
        c = row['certificate']
        p, k, x = c['p'], c['order'], c['lift']
        assert p>=2 and all(p%d for d in range(2,isqrt(p)+1))
        assert all((i*i-x*i+1)%p for i in range(p))
        assert k%2 == 1 and x%p == c['root'] and p**(k+1) == c['modulus']
        values = []
        for poly in row['polynomials']:
            v = d = 0
            for a in poly:
                d, v = d*x+v, v*x+a
            values.append((v,d))
        side = c['simpleSide']
        v,d = values[side]
        assert v%c['modulus'] == 0 and d%p == c['slope'] != 0
        assert values[1-side][0]%c['modulus'] == c['other'] != 0
        assert c['other']%p**k == 0
    print(len(rows),'local certificates checked')


if __name__ == '__main__':
    if not __debug__:
        raise SystemExit('Enable assertions')
    if sys.argv[1:] == ['--check']:
        count = 0
        for n in range(1,5):
            for cs in product(range(-2,3),repeat=3):
                construct(n,[1-2*sum(cs),*cs])
                count += 1
        for width in range(4,66,2):
            for cs in product(range(-1,2),repeat=3):
                at_breadth(width,[1-2*sum(cs),*cs])
                count += 1
        print(count,'matrix identities checked')
        local_checks()
    elif sys.argv[1:2] == ['--breadth']:
        print(json.dumps(at_breadth(int(sys.argv[2]),list(map(int,sys.argv[3:]))),indent=2))
    else:
        print(json.dumps(construct(int(sys.argv[1]),list(map(int,sys.argv[2:]))),indent=2))
