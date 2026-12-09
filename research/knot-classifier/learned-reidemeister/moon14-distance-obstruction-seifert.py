"""Verify signed algebraic Gordian paths for Moon's two target pairs.

Run with Python, SymPy and Spherogram. Every crossing update is checked as
a Murakami algebraic unknotting operation followed by an S-reduction.
The zero-size endpoint identifies the common S-equivalence class exactly.
"""
import json
from itertools import product
from math import gcd

import sympy as sp
from spherogram import Link


def reduce_primitive(column):
    """A unimodular matrix sending a primitive column to the first unit vector."""
    column = sp.Matrix(column)
    change = sp.eye(len(column))
    for i in range(1, len(column)):
        a, b = column[0], column[i]
        if not b:
            continue
        u, v, common = sp.gcdex(a, b)
        step = sp.eye(len(column))
        step[0, 0], step[0, i] = u, v
        step[i, 0], step[i, i] = -b // common, a // common
        column, change = step * column, step * change
    if column[0] == -1:
        change[0, :] *= -1
        column[0] = 1
    assert list(column) == [1] + [0] * (len(column) - 1)
    assert abs(change.det()) == 1
    return change


def discard_enlargement(matrix):
    """Verify the exact first row and column of an elementary enlargement."""
    assert matrix[0, :] == sp.zeros(1, matrix.cols)
    assert list(matrix[:, 0]) == [0, 1] + [0] * (matrix.rows - 2)
    return matrix[2:, 2:]


def destabilize(matrix):
    while matrix.rows and matrix.det() == 0:
        kernel = matrix.T.nullspace()[0]
        kernel *= sp.ilcm(*(entry.q for entry in kernel))
        kernel /= sp.igcd(*kernel)
        change = reduce_primitive(kernel).inv()
        intermediate = change.T * matrix * change
        change = change * sp.diag(1, reduce_primitive(intermediate[1:, 0]).T)
        matrix = discard_enlargement(change.T * matrix * change)
    return matrix


def murakami_step(matrix, sign, vector):
    """Make the signed algebraic enlargement in Chen, section 3, with n=M=0."""
    assert sign in (-1, 1) and gcd(*vector) == 1
    z = sp.Matrix(vector)
    size = matrix.rows
    assert size == len(vector)
    enlarged = sp.diag(sp.zeros(2), matrix)
    enlarged[0, 0], enlarged[1, 0] = sign, 1
    enlarged[2:, 1] = z
    change = sp.eye(size + 2)
    change[1, 0], change[1, 2:] = -sign, sign * z.T
    assert change.det() == 1
    after = discard_enlargement(change.T * enlarged * change)
    assert after == matrix + sign * z * z.T
    return after


def integers(matrix):
    return [[int(x) for x in row] for row in matrix.tolist()]


def field_three_form(matrix):
    """Diagonalize by congruence over F3, keeping the radical."""
    def mod3(matrix):
        return matrix.applyfunc(lambda x: int(x) % 3)

    matrix = mod3(matrix)
    diagonal = []
    while matrix.rows:
        pivot = next((i for i in range(matrix.rows) if matrix[i, i]), None)
        if pivot is None:
            pair = next(((i, j) for i in range(matrix.rows) for j in range(i) if matrix[i, j]), None)
            if pair is None:
                break
            i, j = pair
            change = sp.eye(matrix.rows)
            change[j, i] = 1
            matrix = mod3(change.T * matrix * change)
            pivot = i
        unit = int(matrix[pivot, pivot])
        assert unit in (1, 2)
        diagonal.append(1 if unit == 1 else -1)
        rest = [i for i in range(matrix.rows) if i != pivot]
        # Each nonzero scalar in F3 is its own inverse.
        matrix = mod3(matrix.extract(rest, rest) -
                      unit * matrix.extract(rest, [pivot]) * matrix.extract([pivot], rest))
    return {"quotientDiagonal":diagonal, "nullity":matrix.rows, "wittResidueMod4":sum(diagonal) % 4}


def sixth_root_form(matrix):
    """Inertia at exp(i pi/3) via a congruent integral realification of twice H."""
    a = matrix + matrix.T
    d = matrix.T - matrix
    # 2H = a + i sqrt(3) d. Scale the imaginary-coordinate basis by sqrt(3).
    real = a.row_join(-3*d).col_join((3*d).row_join(3*a))
    assert real == real.T
    coefficients = [int(x) for x in real.charpoly().all_coeffs()]
    nonzero_part = coefficients.copy()
    while nonzero_part[-1] == 0:
        nonzero_part.pop()
    nullity = len(coefficients) - len(nonzero_part)
    # For a real-rooted polynomial Descartes' rule counts positive roots exactly.
    signs = [x for x in nonzero_part if x]
    positive = sum(a*b < 0 for a,b in zip(signs, signs[1:]))
    negative = real.rows - nullity - positive
    assert all(n % 2 == 0 for n in (positive, negative, nullity))
    return {"positive":positive//2, "negative":negative//2, "nullity":nullity//2,
            "signature":(positive-negative)//2, "realCharacteristicCoefficients":coefficients}


def possible_two_step_signs(source, target):
    f, g = source["symmetrizationMod3"], target["symmetrizationMod3"]
    h, k = source["hermitianAtSixthRoot"], target["hermitianAtSixthRoot"]
    assert f["nullity"] - g["nullity"] == h["nullity"] - k["nullity"] == 2
    choices = list(product((1,-1), repeat=2))
    # With exactly two steps the radical drops at both. The new quotient
    # line has coefficient 2*sign mod 3, hence Witt residue -sign, and
    # Hermitian coefficient (2-2*cos(pi/3))*sign = sign over C.
    finite = [ss for ss in choices if (f["wittResidueMod4"] - sum(ss)) % 4 == g["wittResidueMod4"]]
    complex_ = [ss for ss in choices if h["signature"] + sum(ss) == k["signature"]]
    assert set(finite) == {(1,1), (-1,-1)} and set(complex_) == {(1,-1),(-1,1)}
    assert not set(finite).intersection(complex_)
    return {"target":target["knot"], "allowedByF3":finite, "allowedAtSixthRoot":complex_,
            "simultaneouslyAllowed":[]}


def verify_leg(knot, moves):
    t = sp.Symbol("t")
    initial = sp.Matrix(Link(knot).seifert_matrix())
    assert (initial - initial.T).det() == 1
    matrix = destabilize(initial)
    cover_matrix = sp.polys.matrices.DomainMatrix.from_Matrix(matrix + matrix.T)
    cover_rank = cover_matrix.convert_to(sp.GF(3)).rank()
    record = {
        "knot": knot,
        "initialSeifertDimension": initial.rows,
        "reducedSeifertMatrix": integers(matrix),
        "doubleCoverNullityMod3": matrix.rows - cover_rank,
        "symmetrizationMod3": field_three_form(matrix + matrix.T),
        "hermitianAtSixthRoot": sixth_root_form(matrix),
        "reducedAlexanderDeterminant": str((matrix-t*matrix.T).det(method="domain-ge").expand()),
        "updates": [],
    }
    for sign, vector in moves:
        after = murakami_step(matrix, sign, vector)
        matrix = destabilize(after)
        record["updates"].append({
            "sign": sign,
            "column": vector,
            "alexanderDeterminantBeforeDestabilizing": str((after-t*after.T).det(method="domain-ge").expand()),
            "afterDestabilizing": integers(matrix),
        })
    assert matrix.shape == (0, 0)
    return record


def main():
    legs = {
        "8_18": [(1, [0, 0, 0, 0, 0, 1]), (-1, [0, 1])],
        "8_3": [(1, [1, -4])],
        "8_12": [(1, [1, -1, 2, -1])],
    }
    verified = [verify_leg(knot, moves) for knot, moves in legs.items()]
    assert [leg["doubleCoverNullityMod3"] for leg in verified] == [2, 0, 0]
    assert all(leg["doubleCoverNullityMod3"] == leg["symmetrizationMod3"]["nullity"] for leg in verified)
    output = {
        "domain": "S-equivalence classes of integral Seifert matrices",
        "pairs": [["8_18", "8_3"], ["8_18", "8_12"]],
        "signedPathForEachPair": [1, -1, -1],
        "algebraicDistanceIntervalForEachPair": [3, 3],
        "algebraicDistanceForEachPair": 3,
        "lowerBound": "Both endpoint nullity differences are two. In a hypothetical two-step path, both rank-one updates must drop both radicals. Over F3 each drop adds the line with coefficient 2*epsilon to the quotient. At exp(i*pi/3) each adds a Hermitian line of sign epsilon. Changing the Seifert basis preserves the forms, and an elementary enlargement adds a hyperbolic plane to either. Thus the two lists of allowed signs must intersect.",
        "twoStepSigns": [possible_two_step_signs(verified[0], target) for target in verified[1:]],
        "construction": "Follow the source leg to the empty matrix, then reverse the target leg. Signs denote algebraic matrix updates in this Seifert convention.",
        "scope": "Both algebraic distances are exactly three. The lower bound transfers to ordinary Gordian distance. Knot diagrams realizing the three-step path with the specified topological endpoints do not follow from the algebraic upper witness.",
        "reference": "Jie Chen, The algebraic Gordian distance of Seifert matrices, section 3, https://www.math.twcu.ac.jp/~mok/10/proc/11Chen.pdf",
        "legs": verified,
    }
    print(json.dumps(output, indent=2))


if __name__ == "__main__":
    main()
