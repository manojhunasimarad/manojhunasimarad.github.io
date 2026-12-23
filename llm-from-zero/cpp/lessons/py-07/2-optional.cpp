#include <iostream>
#include <optional>
#include <string>

std::optional<int> parse_age(const std::string& text) {
    if (text.empty() || text.size() > 3) return std::nullopt;
    int value = 0;
    for (char ch : text) {
        if (ch < '0' || ch > '9') return std::nullopt;  // not a digit: no answer
        value = value * 10 + (ch - '0');
    }
    return value;
}

int main() {
    for (std::string t : {"42", "4x", ""}) {
        std::optional<int> age = parse_age(t);
        if (age) std::cout << "\"" << t << "\" -> " << *age << "\n";
        else std::cout << "\"" << t << "\" -> not a number\n";
    }
}
