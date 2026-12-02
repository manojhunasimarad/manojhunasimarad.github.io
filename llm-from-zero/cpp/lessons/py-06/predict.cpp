#include <fstream>
#include <iostream>
#include <string>

int main() {
    { std::ofstream("a.txt") << "x\ny\n"; }
    { std::ofstream("a.txt") << "z\n"; }
    std::ifstream in("a.txt");
    std::string line;
    int lines = 0;
    while (std::getline(in, line)) lines += 1;
    std::cout << lines << "\n";
}
