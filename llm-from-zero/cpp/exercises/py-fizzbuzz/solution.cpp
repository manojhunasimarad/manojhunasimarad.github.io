#include <string>
#include <vector>

std::vector<std::string> fizzbuzz(int n) {
    std::vector<std::string> out;
    for (int i = 1; i <= n; ++i) {
        if (i % 15 == 0) {
            out.push_back("FizzBuzz");
        } else if (i % 3 == 0) {
            out.push_back("Fizz");
        } else if (i % 5 == 0) {
            out.push_back("Buzz");
        } else {
            out.push_back(std::to_string(i));
        }
    }
    return out;
}
