int main() {
    CHECK_EQ(count_ways(0), 1LL);
    CHECK_EQ(count_ways(1), 1LL);
    CHECK_EQ(count_ways(2), 2LL);
    CHECK_EQ(count_ways(3), 3LL);
    CHECK_EQ(count_ways(5), 8LL);
    CHECK_EQ(count_ways(30), 1346269LL);
    return lfz::summary();
}
