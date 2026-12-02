int main() {
    CHECK_EQ(sum_to(4), 10LL);
    CHECK_EQ(sum_to(1), 1LL);
    CHECK_EQ(sum_to(100), 5050LL);
    CHECK_EQ(sum_to(0), 0LL);
    CHECK_EQ(sum_to(-5), 0LL);
    CHECK_EQ(sum_to(100000), 5000050000LL);  // too big for a 32-bit int
    return lfz::summary();
}
