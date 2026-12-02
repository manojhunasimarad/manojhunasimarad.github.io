#include <iostream>
#include <string>

std::string sign(int n) {
    if (n > 0) {
        return "positive";
    } else if (n < 0) {
        return "negative";
    }
    return "zero";
}

int main() {
    std::cout << sign(5) << " " << sign(-2) << " " << sign(0) << "\n";
}
