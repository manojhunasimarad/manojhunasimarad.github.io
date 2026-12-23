#include <algorithm>
#include <iostream>
#include <set>
#include <string>
#include <vector>

int main() {
    std::vector<std::string> words{"pear", "fig", "apple", "fig", "kiwi"};
    std::set<std::string> unique(words.begin(), words.end());  // duplicates gone, sorted
    for (const auto& w : unique) std::cout << w << " ";
    std::cout << "\n";
    std::sort(words.begin(), words.end(), [](const std::string& a, const std::string& b) {
        if (a.size() != b.size()) return a.size() < b.size();  // shorter first
        return a < b;                                          // then alphabetical
    });
    for (const auto& w : words) std::cout << w << " ";
    std::cout << "\n";
}
