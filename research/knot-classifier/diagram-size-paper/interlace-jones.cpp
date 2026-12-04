// Evaluate every signed resolution of a one-component knot shadow.
// Crossing labels in the unsigned Gauss word are 0,...,n-1, each used twice.
// A set bit in the result index means a negative crossing. A term of degree
// e in Regina's sqrt(t) Jones polynomial has value A^(-2e) in this field.
#include <algorithm>
#include <array>
#include <cstdint>

namespace {
constexpr int prime = 65537;
constexpr int max_crossings = 16;
using Byte = std::uint8_t;
using Mask = unsigned;
using Graph = std::array<Mask, max_crossings>;

int residue(std::int64_t a) {
    const int r = static_cast<int>(a % prime);
    return r < 0 ? r + prime : r;
}

int centered(std::int64_t a) {
    const int r = residue(a);
    return r > prime / 2 ? r - prime : r;
}

int power(int a, int exponent) {
    int result = 1;
    while (exponent > 0) {
        if (exponent & 1) result = residue(std::int64_t(result) * a);
        a = residue(std::int64_t(a) * a);
        exponent >>= 1;
    }
    return result;
}

// Two chords interlace precisely when the interval between the endpoints
// of one chord contains exactly one endpoint of the other.
bool interlacement(int n, const int* word, Graph& graph) {
    std::array<int, max_crossings> first, last;
    first.fill(-1);
    last.fill(-1);
    for (int pos = 0; pos < 2*n; ++pos) {
        const int v = word[pos];
        if (v < 0 || v >= n || last[v] != -1) return false;
        if (first[v] == -1) first[v] = pos;
        else last[v] = pos;
    }
    for (int v = 0; v < n; ++v) {
        for (int u = 0; u < v; ++u) {
            const bool first_inside = first[v] < first[u] && first[u] < last[v];
            const bool last_inside = first[v] < last[u] && last[u] < last[v];
            if (first_inside != last_inside) {
                graph[v] |= 1u << u;
                graph[u] |= 1u << v;
            }
        }
    }
    return true;
}

// First obtain det(G + diag(s)) for every s over GF(2).
// In a principal minor of the zero-diagonal symmetric G, permutation cycles
// of length >2 cancel with their reverses. The determinant is therefore the
// parity of the perfect matchings, found by pairing the first remaining vertex.
void diagonal_nullities(int n, const Graph& graph, Byte* table) {
    const Mask count = 1u << n, full = count - 1;
    table[full] = 1;  // determinant of the empty principal submatrix
    for (Mask remaining = 1; remaining < count; ++remaining) {
        const Mask omitted = full ^ remaining;
        Byte parity = 0;
        if (!__builtin_parity(remaining)) {
            const int v = __builtin_ctz(remaining);
            const Mask without_v = omitted | (1u << v);
            for (Mask choices = graph[v] & remaining; choices; choices &= choices-1) {
                const Mask bit = choices & -choices;
                parity ^= table[without_v | bit];
            }
        }
        table[omitted] = parity;
    }
    // Expand the determinant multilinearly in the diagonal entries. The
    // coefficient of the squarefree monomial indexed by T is G's principal
    // minor on the complement of T. A subset sum evaluates all bit vectors.
    for (Mask step = 1; step < count; step *= 2)
        for (Mask block = 0; block < count; block += 2*step)
            for (Mask j = block; j < block+step; ++j)
                table[j+step] ^= table[j];

    // Nullity equals distance to the nearest nonsingular diagonal choice.
    // Each flip changes rank by at most one. A symmetric matrix of rank r
    // has a nonsingular principal r-minor (symmetric elimination using 1x1
    // or 2x2 pivots). Its remaining Schur complement is zero, so toggling
    // the n-r complementary diagonal entries makes the whole matrix invertible.
    for (Mask s = 0; s < count; ++s) table[s] = table[s] ? 0 : n+1;
    for (Mask step = 1; step < count; step *= 2)
        for (Mask block = 0; block < count; block += 2*step)
            for (Mask j = block; j < block+step; ++j) {
                const Byte x = table[j], y = table[j+step];
                table[j] = std::min(x, static_cast<Byte>(y+1));
                table[j+step] = std::min(y, static_cast<Byte>(x+1));
            }
}

// The input is centered mod 65537. Fifteen unreduced stages fit in int32.
// For n=16 recenter midway before continuing the exact signed butterflies.
void walsh(int n, int* table) {
    const int count = 1 << n;
    for (int step = 1; step < count; step *= 2) {
        if (n == 16 && step == 256)
            for (int i = 0; i < count; ++i) table[i] = centered(table[i]);
        for (int block = 0; block < count; block += 2*step)
            for (int j = block; j < block+step; ++j) {
                const int x = table[j], y = table[j+step];
                table[j] = x+y;
                table[j+step] = x-y;
            }
    }
}
}  // namespace

extern "C" int interlace_jones(int n, const int* gauss, int A, int* out) {
    if (n < 0 || n > max_crossings || !out || A <= 0 || A >= prime) return 0;
    if (n == 0) { out[0] = 1; return 1; }
    if (!gauss) return 0;
    Graph graph{};
    if (!interlacement(n, gauss, graph)) return 0;

    std::array<Byte, 1 << max_crossings> nullities;
    diagonal_nullities(n, graph, nullities.data());
    const int count = 1 << n, inv = power(A, prime-2);
    const int delta = residue(-std::int64_t(A)*A - std::int64_t(inv)*inv);
    std::array<int, max_crossings+1> circles, spectrum, normalization;
    circles[0] = 1;
    for (int k = 1; k <= n; ++k) circles[k] = centered(std::int64_t(circles[k-1])*delta);
    // Circuit-nullity (Traldi, arXiv:0903.4405): for a connected Euler
    // circuit the number of circles is one plus this nullity. Bit zero is
    // the orientation-consistent smoothing, bit one the inconsistent one.
    for (int s = 0; s < count; ++s) out[s] = circles[nullities[s]];

    // The bracket is the XOR convolution with A^(n-2 popcount(s)).
    // Its Walsh multiplier at weight k is (A+1/A)^(n-k) (A-1/A)^k.
    // The final factor removes the Walsh scale and the diagram writhe.
    const int twist = residue(-std::int64_t(power(A,3)));
    const int divide = power(count, prime-2);
    for (int k = 0; k <= n; ++k) {
        spectrum[k] = residue(std::int64_t(power(residue(A+inv),n-k)) * power(residue(A-inv),k));
        normalization[k] = residue(std::int64_t(divide) * power(twist,(2*k-n+prime-1)%(prime-1)));
    }
    walsh(n,out);
    for (int s = 0; s < count; ++s)
        out[s] = centered(std::int64_t(out[s]) * spectrum[__builtin_popcount(s)]);
    walsh(n,out);
    for (int s = 0; s < count; ++s)
        out[s] = residue(std::int64_t(out[s]) * normalization[__builtin_popcount(s)]);
    return 1;
}
