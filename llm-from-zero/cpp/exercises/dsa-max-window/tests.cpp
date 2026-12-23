int main() {
    using R = std::optional<long long>;
    CHECK_EQ(max_window_sum({2, 1, 5, 1, 3, 2}, 3), R(9));
    CHECK_EQ(max_window_sum({1, -2, 3, 4}, 2), R(7));
    CHECK_EQ(max_window_sum({5}, 1), R(5));
    CHECK_EQ(max_window_sum({1, 2}, 3), R());
    CHECK_EQ(max_window_sum({1, 2}, 0), R());
    return lfz::summary();
}
