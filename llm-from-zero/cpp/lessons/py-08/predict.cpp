#include <iostream>
#include <random>

int main() {
    std::mt19937 a(7), b(7);
    bool first = a() == b();
    bool second = a() == b();
    std::cout << std::boolalpha << first << " " << second << "\n";
}
