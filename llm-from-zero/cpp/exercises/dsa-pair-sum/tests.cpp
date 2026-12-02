int main() {
    using P = std::optional<std::pair<int, int>>;
    CHECK_EQ(pair_with_sum({2, 7, 11, 15}, 9), P(std::make_pair(0, 1)));
    CHECK_EQ(pair_with_sum({3, 2, 4}, 6), P(std::make_pair(1, 2)));
    CHECK_EQ(pair_with_sum({3, 3}, 6), P(std::make_pair(0, 1)));
    CHECK_EQ(pair_with_sum({1, 5, 1, 5}, 6), P(std::make_pair(0, 1)));
    CHECK_EQ(pair_with_sum({1, 2, 3}, 7), P());
    CHECK_EQ(pair_with_sum({4}, 8), P());
    return lfz::summary();
}
