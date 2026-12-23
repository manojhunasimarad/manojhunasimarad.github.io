#include <algorithm>
#include <string>

std::string reverse_text(std::string s) {
    std::reverse(s.begin(), s.end());
    return s;
}
