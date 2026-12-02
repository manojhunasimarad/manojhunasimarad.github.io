#include <iostream>
#include <vector>

int main() {
    std::vector<int> scores{70, 85, 62};
    scores.push_back(91);  // add to the end
    std::cout << scores.size() << " scores, first " << scores[0] << ", last " << scores.back() << "\n";
    int total = 0;
    for (int s : scores) total += s;  // visit each value
    std::cout << "total " << total << "\n";
}
