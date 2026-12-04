// Read the dual ASCII output of plantri -qdc2m2a at sizes 10..15.
// Write one-component maps verbatim to stdout; write map counts to stderr.
#include <array>
#include <cstdint>
#include <iostream>
#include <sstream>
#include <stdexcept>
#include <string>

namespace {
constexpr int max_vertices = 15;
using Neighbours = std::array<std::array<int, 4>, max_vertices>;

int first_port(const std::array<int, 4>& row, int neighbour) {
    // Parallel edges form one consecutive block in this dual ASCII format.
    for (int j = 0; j < 4; ++j)
        if (row[j] == neighbour && row[(j + 3) % 4] != neighbour) return j;
    throw std::runtime_error("missing reciprocal adjacency");
}

bool single_component(int n, const std::string& code) {
    if (n < 10 || n > max_vertices || code.size() != static_cast<std::size_t>(5 * n - 1))
        throw std::runtime_error("unexpected size or encoding");
    Neighbours neighbours{};
    for (int v = 0; v < n; ++v) {
        if (v && code[5*v-1] != ',') throw std::runtime_error("missing delimiter");
        for (int p = 0; p < 4; ++p) {
            int w = code[5*v+p] - 'a';
            if (w < 0 || w >= n || w == v) throw std::runtime_error("invalid neighbour");
            neighbours[v][p] = w;
        }
    }
    std::array<int, 4 * max_vertices> reverse_port;
    reverse_port.fill(-1);
    for (int v = 0; v < n; ++v) {
        for (int p = 0; p < 4; ++p) {
            int w = neighbours[v][p];
            if (w <= v || neighbours[v][(p + 3) % 4] == w) continue;
            int q = first_port(neighbours[w], v);
            int size = 1;
            while (size < 4 && neighbours[v][(p + size) % 4] == w) ++size;
            if (size == 4 || neighbours[w][(q + size) % 4] == v)
                throw std::runtime_error("unsupported or inconsistent parallel block");
            for (int k = 0; k < size; ++k) {
                int a = 4*v + (p + k) % 4, b = 4*w + (q + size - 1 - k) % 4;
                if (neighbours[w][b % 4] != v || reverse_port[a] != -1 || reverse_port[b] != -1)
                    throw std::runtime_error("ambiguous reciprocal ports");
                reverse_port[a] = b;
                reverse_port[b] = a;
            }
        }
    }
    for (int i = 0; i < 4*n; ++i)
        if (reverse_port[i] < 0) throw std::runtime_error("unpaired port");
    int dart = 0, travelled = 0;
    do {
        // Cross an edge; leave its far end through the opposite port.
        dart = reverse_port[dart] ^ 2;
        ++travelled;
    } while (dart != 0);
    return travelled == 2*n;
}
} // namespace

int main() {
    std::ios::sync_with_stdio(false);
    std::cin.tie(nullptr);
    std::uint64_t maps = 0, shadows = 0;
    try {
        for (std::string line; std::getline(std::cin, line);) {
            std::istringstream fields(line);
            int n;
            std::string code, extra;
            if (!(fields >> n >> code) || fields >> extra) throw std::runtime_error("invalid line");
            ++maps;
            if (single_component(n, code)) {
                ++shadows;
                std::cout << line << '\n';
            }
        }
        if (std::cin.bad() || !std::cout) throw std::runtime_error("stream I/O failed");
    } catch (const std::exception& error) {
        std::cerr << "map " << maps << ": " << error.what() << '\n';
        return 1;
    }
    std::cerr << maps << ' ' << shadows << '\n';
}
