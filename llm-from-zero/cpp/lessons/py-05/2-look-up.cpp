#include <iostream>
#include <map>
#include <string>

int main() {
    std::map<std::string, int> age{{"asha", 31}, {"ravi", 27}};
    std::cout << age.count("asha") << " " << age.count("meena") << "\n";  // is it there? 1 or 0
    auto it = age.find("ravi");
    if (it != age.end()) std::cout << it->first << " is " << it->second << "\n";
    std::cout << age.size() << " entries before\n";
    int m = age["meena"];  // [] adds a missing key
    std::cout << m << " for meena, " << age.size() << " entries after\n";
}
