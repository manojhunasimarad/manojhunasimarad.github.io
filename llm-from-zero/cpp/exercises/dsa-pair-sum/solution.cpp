#include <optional>
#include <unordered_map>
#include <utility>
#include <vector>

std::optional<std::pair<int, int>> pair_with_sum(const std::vector<int>& nums, int target) {
    std::unordered_map<int, int> seen;  // value -> first position where it appeared
    for (int j = 0; j < static_cast<int>(nums.size()); ++j) {
        const int x = nums[j];
        auto it = seen.find(target - x);
        if (it != seen.end()) {
            return std::make_pair(it->second, j);
        }
        seen.emplace(x, j);  // emplace keeps the first position if x is already there
    }
    return std::nullopt;
}
