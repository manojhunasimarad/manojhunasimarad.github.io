#include <algorithm>
#include <optional>
#include <vector>

std::optional<long long> max_window_sum(const std::vector<int>& nums, int k) {
    const int n = static_cast<int>(nums.size());
    if (k < 1 || k > n) {
        return std::nullopt;
    }
    long long window = 0;
    for (int i = 0; i < k; ++i) window += nums[i];
    long long best = window;
    for (int i = k; i < n; ++i) {
        window += nums[i] - nums[i - k];
        best = std::max(best, window);
    }
    return best;
}
