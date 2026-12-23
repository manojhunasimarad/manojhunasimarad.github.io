#include <iostream>
#include <string>

int main() {
    int total = 0;
    for (int i = 1; i < 5; ++i) {  // i takes 1, 2, 3, 4
        total = total + i;
    }
    std::cout << total << "\n";

    for (char ch : std::string("cat")) {  // one character at a time
        std::cout << ch << "\n";
    }

    int n = 20, steps = 0;
    while (n > 1) {  // halve even numbers, otherwise 3n + 1
        if (n % 2 == 0) {
            n = n / 2;
        } else {
            n = 3 * n + 1;
        }
        ++steps;
    }
    std::cout << steps << "\n";
}
