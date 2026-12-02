#include <cmath>
#include <vector>

double average_loss(const std::vector<std::vector<int>>& counts, const std::vector<int>& ids) {
    const double vocab_size = static_cast<double>(counts.size());
    double total = 0.0;
    int pairs = 0;
    for (std::size_t i = 0; i + 1 < ids.size(); ++i) {
        const int a = ids[i], b = ids[i + 1];
        int row_total = 0;
        for (int c : counts[a]) row_total += c;
        const double p = (counts[a][b] + 1.0) / (row_total + vocab_size);
        total += -std::log(p);
        pairs += 1;
    }
    return total / pairs;
}
