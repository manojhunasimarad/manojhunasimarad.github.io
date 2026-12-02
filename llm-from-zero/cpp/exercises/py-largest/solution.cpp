#include <optional>
#include <vector>

std::optional<int> largest(const std::vector<int>& numbers) {
    if (numbers.empty()) {
        return std::nullopt;
    }
    int best = numbers[0];
    for (int x : numbers) {
        if (x > best) {
            best = x;
        }
    }
    return best;
}
