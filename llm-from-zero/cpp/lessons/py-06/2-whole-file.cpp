#include <fstream>
#include <iostream>
#include <sstream>
#include <string>

int main() {
    { std::ofstream("poem.txt") << "roses\nviolets\n"; }
    std::ifstream in("poem.txt");
    if (!in) {
        std::cout << "could not open the file\n";
        return 1;
    }
    std::ostringstream all;
    all << in.rdbuf();  // copy the whole file
    std::string text = all.str();
    std::cout << text.size() << " bytes, starting " << text.substr(0, 5) << "\n";
}
