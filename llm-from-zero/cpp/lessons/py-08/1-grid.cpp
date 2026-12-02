#include <iomanip>
#include <iostream>
#include <vector>

int main() {
    std::vector<std::vector<int>> grid(2, std::vector<int>(3, 0));  // 2 rows of 3 zeros
    grid[0][1] = 3;
    grid[0][2] = 1;
    grid[1][0] = 2;
    std::cout << std::fixed << std::setprecision(2);
    for (const auto& row : grid) {
        int total = 0;
        for (int c : row) total += c;
        for (int c : row) std::cout << static_cast<double>(c) / total << " ";
        std::cout << "\n";
    }
}
