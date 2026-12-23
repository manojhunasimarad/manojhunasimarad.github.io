#include <utility>
#include <vector>

std::vector<std::pair<int, int>> make_pairs(const std::vector<int>& ids) {
    std::vector<std::pair<int, int>> pairs;
    for (std::size_t i = 0; i + 1 < ids.size(); ++i) pairs.push_back({ids[i], ids[i + 1]});
    return pairs;
}
