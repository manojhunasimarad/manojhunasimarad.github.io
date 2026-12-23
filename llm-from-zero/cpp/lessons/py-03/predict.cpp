#include <iostream>
#include <string>

int main() {
    std::string a = "cat";
    std::string b = a;
    b[0] = 'b';
    std::cout << a << " " << b << "\n";
}
