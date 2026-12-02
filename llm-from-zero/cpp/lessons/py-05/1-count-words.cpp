#include <iostream>
#include <map>
#include <sstream>
#include <string>

int main() {
    std::istringstream text("to be or not to be");
    std::map<std::string, int> counts;
    std::string w;
    while (text >> w) counts[w] += 1;  // a missing word starts at 0
    for (const auto& [word, n] : counts) std::cout << word << ": " << n << "\n";
}
