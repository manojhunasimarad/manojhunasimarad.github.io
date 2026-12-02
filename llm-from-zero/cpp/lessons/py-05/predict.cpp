#include <iostream>
#include <map>

int main() {
    std::map<char, int> m;
    m['b'] = 2;
    m['a'] += 1;
    int c = m['c'];
    std::cout << m.size() << " " << m.begin()->first << " " << c << "\n";
}
