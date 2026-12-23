#include <iostream>

int main() {
    for (int i = 0; i < 3; ++i) {
        if (i % 2 == 0) {
            std::cout << i << " even\n";
        } else {
            std::cout << i << " odd\n";
        }
    }
}
