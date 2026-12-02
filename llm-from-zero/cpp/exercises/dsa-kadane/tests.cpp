int main() {
    CHECK_EQ(max_subarray({-2, 1, -3, 4, -1, 2, 1, -5, 4}), 6LL);
    CHECK_EQ(max_subarray({-3, -1, -2}), -1LL);
    CHECK_EQ(max_subarray({5}), 5LL);
    CHECK_EQ(max_subarray({1, 2, 3}), 6LL);
    return lfz::summary();
}
