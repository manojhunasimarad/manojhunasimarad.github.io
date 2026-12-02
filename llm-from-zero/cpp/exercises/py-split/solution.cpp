#include <utility>
#include <vector>

std::pair<std::vector<int>, std::vector<int>> split_data(const std::vector<int>& ids, double train_fraction) {
    const auto n = static_cast<std::ptrdiff_t>(ids.size() * train_fraction);
    std::vector<int> train(ids.begin(), ids.begin() + n);
    std::vector<int> validation(ids.begin() + n, ids.end());
    return {train, validation};
}
