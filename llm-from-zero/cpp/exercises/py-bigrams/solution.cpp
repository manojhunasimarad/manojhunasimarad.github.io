#include <vector>

std::vector<std::vector<int>> count_bigrams(const std::vector<int>& ids, int vocab_size) {
    std::vector<std::vector<int>> counts(vocab_size, std::vector<int>(vocab_size, 0));
    for (std::size_t i = 0; i + 1 < ids.size(); ++i) counts[ids[i]][ids[i + 1]] += 1;
    return counts;
}
