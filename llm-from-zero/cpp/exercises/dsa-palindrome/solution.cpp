#include <cctype>
#include <string>

bool is_palindrome(const std::string& s) {
    if (s.empty()) return true;
    std::size_t i = 0, j = s.size() - 1;
    auto alnum = [](char c) { return std::isalnum(static_cast<unsigned char>(c)) != 0; };
    auto lower = [](char c) { return std::tolower(static_cast<unsigned char>(c)); };
    while (i < j) {
        if (!alnum(s[i])) ++i;
        else if (!alnum(s[j])) --j;
        else if (lower(s[i]) != lower(s[j])) return false;
        else { ++i; --j; }
    }
    return true;
}
