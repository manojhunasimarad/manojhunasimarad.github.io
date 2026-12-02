#include <cctype>
#include <string>

int count_vowels(const std::string& s) {
    int n = 0;
    for (char ch : s) {
        const char c = static_cast<char>(std::tolower(static_cast<unsigned char>(ch)));
        if (c == 'a' || c == 'e' || c == 'i' || c == 'o' || c == 'u') {
            ++n;
        }
    }
    return n;
}
