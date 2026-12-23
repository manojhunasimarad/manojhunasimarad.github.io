int main() {
    CHECK_EQ(is_even(4), true);
    CHECK_EQ(is_even(7), false);
    CHECK_EQ(is_even(0), true);
    CHECK_EQ(is_even(-2), true);
    CHECK_EQ(is_even(-3), false);
    return lfz::summary();
}
