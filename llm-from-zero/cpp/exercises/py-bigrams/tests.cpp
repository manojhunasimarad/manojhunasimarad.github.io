int main() {
    using Grid = std::vector<std::vector<int>>;
    CHECK_EQ(count_bigrams({0, 1, 0, 1, 2}, 3), (Grid{{0, 2, 0}, {1, 0, 1}, {0, 0, 0}}));
    CHECK_EQ(count_bigrams({}, 2), (Grid{{0, 0}, {0, 0}}));
    CHECK_EQ(count_bigrams({1}, 2), (Grid{{0, 0}, {0, 0}}));
    return lfz::summary();
}
