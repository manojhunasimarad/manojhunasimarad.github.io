#include <map>
#include <string>

std::map<char, int> count_chars(const std::string& text) {
    std::map<char, int> counts;
    for (char ch : text) counts[ch] += 1;
    return counts;
}
