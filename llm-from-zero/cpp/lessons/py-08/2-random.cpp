#include <iostream>
#include <random>
#include <vector>

// Pick a position with the given probabilities, using one raw number from the generator.
int sample(const std::vector<double>& probs, std::mt19937& gen) {
    const double u = gen() / (static_cast<double>(std::mt19937::max()) + 1.0);  // 0 <= u < 1
    double running = 0.0;
    for (std::size_t i = 0; i < probs.size(); ++i) {
        running += probs[i];
        if (u < running) return static_cast<int>(i);
    }
    return static_cast<int>(probs.size()) - 1;
}

int main() {
    std::mt19937 gen(42);  // fixed seed: the same draws every run
    const std::vector<double> probs{0.7, 0.2, 0.1};
    std::vector<int> seen(3, 0);
    for (int i = 0; i < 1000; ++i) seen[sample(probs, gen)] += 1;
    std::cout << seen[0] << " " << seen[1] << " " << seen[2] << "\n";
}
