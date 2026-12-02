#include <iostream>

int main() {
    std::cout << 7 + 2 << " " << 7 - 2 << " " << 7 * 2 << "\n";
    std::cout << 7 / 2 << " " << 7 % 2 << "\n";    // both sides are int: the fraction is dropped
    std::cout << 7 / 2.0 << "\n";                  // one side is a double: 3.5
    std::cout << -7 / 2 << " " << -7 % 2 << "\n";  // int division rounds toward zero
}
