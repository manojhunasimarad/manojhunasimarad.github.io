#include <algorithm>
#include <vector>

long long max_subarray(const std::vector<int>& nums) {
    long long current = nums[0], best = nums[0];
    for (std::size_t i = 1; i < nums.size(); ++i) {
        current = std::max<long long>(nums[i], current + nums[i]);
        best = std::max(best, current);
    }
    return best;
}
