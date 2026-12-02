int main() {
    using P = std::vector<double>;
    CHECK_EQ(to_probs({1, 1, 2}), (P{0.25, 0.25, 0.5}));
    CHECK_EQ(to_probs({3}), P{1.0});
    CHECK_EQ(to_probs({0, 7}), (P{0.0, 1.0}));
    CHECK_EQ(to_probs({0, 0}), (P{0.5, 0.5}));
    CHECK_EQ(to_probs({0, 0, 0, 0}), (P{0.25, 0.25, 0.25, 0.25}));
    return lfz::summary();
}
