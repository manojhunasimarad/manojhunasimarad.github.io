#include <vector>

std::vector<double> to_probs(const std::vector<int>& row) {
    int total = 0;
    for (int c : row) total += c;
    std::vector<double> probs;
    for (int c : row) probs.push_back(total == 0 ? 1.0 / row.size() : static_cast<double>(c) / total);
    return probs;
}
