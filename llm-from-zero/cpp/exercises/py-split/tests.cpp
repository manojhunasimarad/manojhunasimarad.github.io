int main() {
    using V = std::vector<int>;
    using Split = std::pair<V, V>;
    const V ten{0, 1, 2, 3, 4, 5, 6, 7, 8, 9};
    CHECK_EQ(split_data(ten, 0.8), (Split{{0, 1, 2, 3, 4, 5, 6, 7}, {8, 9}}));
    CHECK_EQ(split_data(ten, 0.5), (Split{{0, 1, 2, 3, 4}, {5, 6, 7, 8, 9}}));
    CHECK_EQ(split_data({}, 0.9), (Split{{}, {}}));
    return lfz::summary();
}
