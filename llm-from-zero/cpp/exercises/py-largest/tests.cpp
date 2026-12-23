int main() {
    CHECK_EQ(largest({3, 9, 2}), std::optional<int>(9));
    CHECK_EQ(largest({5}), std::optional<int>(5));
    CHECK_EQ(largest({-7, -2, -9}), std::optional<int>(-2));
    CHECK_EQ(largest({}), std::optional<int>());
    return lfz::summary();
}
