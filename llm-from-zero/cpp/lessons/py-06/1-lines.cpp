#include <fstream>
#include <iostream>
#include <string>

int main() {
    {
        std::ofstream out("notes.txt");
        out << "first line\n" << "second line\n";
    }  // out closes the file here
    std::ifstream in("notes.txt");
    std::string line;
    int n = 0;
    while (std::getline(in, line)) {
        n += 1;
        std::cout << n << ": " << line << "\n";
    }
}
