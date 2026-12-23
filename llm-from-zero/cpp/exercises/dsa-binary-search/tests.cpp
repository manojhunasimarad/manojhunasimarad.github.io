int main() {
    CHECK_EQ(binary_search({1, 3, 5, 7, 9}, 7), 3);
    CHECK_EQ(binary_search({1, 3, 5, 7, 9}, 4), -1);
    CHECK_EQ(binary_search({}, 1), -1);
    CHECK_EQ(binary_search({2}, 2), 0);
    CHECK_EQ(binary_search({1, 3}, 1), 0);
    return lfz::summary();
}
