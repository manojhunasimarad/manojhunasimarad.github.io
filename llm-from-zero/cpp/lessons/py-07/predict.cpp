#include <iostream>
#include <optional>

std::optional<int> half(int n) {
    if (n % 2 != 0) return std::nullopt;
    return n / 2;
}

int main() {
    std::cout << half(8).value_or(-1) << " " << half(7).value_or(-1) << "\n";
}
