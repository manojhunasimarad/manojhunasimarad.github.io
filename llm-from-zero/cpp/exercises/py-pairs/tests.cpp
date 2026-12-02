int main() {
    using Pairs = std::vector<std::pair<int, int>>;
    CHECK_EQ(make_pairs({5, 1, 4, 2}), (Pairs{{5, 1}, {1, 4}, {4, 2}}));
    CHECK_EQ(make_pairs({7}), Pairs{});
    CHECK_EQ(make_pairs({}), Pairs{});
    return lfz::summary();
}
