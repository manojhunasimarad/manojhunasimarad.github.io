#include <cctype>
#include <sstream>
#include <string>
#include <vector>

std::vector<std::string> split_words(const std::string& text) {
    const std::string trim = ".,!?;:\"'()";
    std::vector<std::string> out;
    std::istringstream in(text);
    std::string w;
    while (in >> w) {  // >> splits on any whitespace: spaces, tabs, new lines
        for (char& ch : w) ch = static_cast<char>(std::tolower(static_cast<unsigned char>(ch)));
        const auto first = w.find_first_not_of(trim);
        if (first == std::string::npos) continue;  // nothing left after trimming
        const auto last = w.find_last_not_of(trim);
        out.push_back(w.substr(first, last - first + 1));
    }
    return out;
}
