#include <optional>
#include <unordered_map>
#include <utility>
#include <vector>

std::optional<std::pair<int, int>> pair_with_sum(const std::vector<int>& nums, int target) {
    (void)nums; (void)target;
    return std::nullopt;  // replace: one pass with a hash map from value to first position
}
