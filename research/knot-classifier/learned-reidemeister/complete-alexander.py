"""Exact arithmetic for the complete Alexander neighbor construction.

python3 complete-alexander.py 1 -1 1      # n=1, target t + t^-1 - 1
python3 complete-alexander.py --check     # includes moon-local.json checks

Arguments after n are c0,c1,... for c0 + sum c_i(t^i + t^-i).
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
    assert b[max(b)] == 1
    while a:
        k = max(a)-max(b)
        assert k >= lo
        q[k] = a[max(a)]
        a = add(a,mul({k:-q[k]},b))
    return q


def construct(n,coeff):
    if n < 1 or not coeff or coeff[0]+2*sum(coeff[1:]) != 1:
        raise ValueError("Use a positive n and a symmetric target with Q(1)=1")
    Q = {j:c for i,c in enumerate(coeff) if c for j in {i,-i}}
    f = {3:1,1:-1,0:1}
    a = mul({0:1,1:1},mul({3:1},bar(f)))
    b = mul({1:-1},f)
    assert add(a,b) == one
    P = power(mul(f,bar(f)),n)
    e = add(*(mul({0:comb(2*n-1,i)},mul(power(a,i),power(b,2*n-1-i))) for i in range(n,2*n)))
    s = add(one,mul({0:-1},mul(add(one,Q),e)))
    r = add(s,mul({0:-sum(s.values())},P))
    norm = mul(r,bar(r))
    m = divide(add(Q,norm),P)
    assert P == bar(P) and sum(P.values()) == 1 and max(P)-min(P) == 6*n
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
        print(count,'matrix identities checked')
        local_checks()
    else:
        print(json.dumps(construct(int(sys.argv[1]),list(map(int,sys.argv[2:]))),indent=2))
