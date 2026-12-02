int main() {
    CHECK_EQ(split_words("Hello, world! It's (really) fine."), (std::vector<std::string>{"hello", "world", "it's", "really", "fine"}));
    CHECK_EQ(split_words("  one\ttwo\nthree  "), (std::vector<std::string>{"one", "two", "three"}));
    CHECK_EQ(split_words(" ... \"?\" "), std::vector<std::string>{});
    CHECK_EQ(split_words(""), std::vector<std::string>{});
    return lfz::summary();
}
