#include <algorithm>
#include <map>
#include <string>
#include <utility>
#include <vector>

std::vector<std::pair<std::string, int>> top_n(const std::map<std::string, int>& counts, int n) {
    std::vector<std::pair<std::string, int>> items(counts.begin(), counts.end());
    std::sort(items.begin(), items.end(), [](const auto& a, const auto& b) {
        if (a.second != b.second) return a.second > b.second;  // higher count first
        return a.first < b.first;                              // equal counts: smaller item first
    });
    if (n < static_cast<int>(items.size())) items.resize(n);
    return items;
}
