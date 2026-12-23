int main() {
    CHECK_EQ(count_chars("hello"), (std::map<char, int>{{'h', 1}, {'e', 1}, {'l', 2}, {'o', 1}}));
    CHECK_EQ(count_chars("a a"), (std::map<char, int>{{'a', 2}, {' ', 1}}));
    CHECK_EQ(count_chars(""), (std::map<char, int>{}));
    return lfz::summary();
}
