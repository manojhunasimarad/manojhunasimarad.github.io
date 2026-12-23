int main() {
    CHECK_EQ(vocabulary("hello world"), (std::vector<char>{' ', 'd', 'e', 'h', 'l', 'o', 'r', 'w'}));
    CHECK_EQ(vocabulary(""), std::vector<char>{});
    CHECK_EQ(vocabulary("aaa"), std::vector<char>{'a'});
    return lfz::summary();
}
