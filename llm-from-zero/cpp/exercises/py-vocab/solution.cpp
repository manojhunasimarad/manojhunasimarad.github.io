#include <set>
#include <string>
#include <vector>

std::vector<char> vocabulary(const std::string& text) {
    std::set<char> seen(text.begin(), text.end());
    return std::vector<char>(seen.begin(), seen.end());
}
