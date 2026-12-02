#include <iostream>
#include <vector>

int main() {
    std::vector<int> a{3, 1, 2};
    std::vector<int> b = a;  // a copy
    b.push_back(9);
    std::cout << a.size() << " " << b.size() << "\n";
}
