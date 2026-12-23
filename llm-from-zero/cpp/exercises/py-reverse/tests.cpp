int main() {
    CHECK_EQ(reverse_text("abc"), std::string("cba"));
    CHECK_EQ(reverse_text("a b"), std::string("b a"));
    CHECK_EQ(reverse_text(""), std::string(""));
    return lfz::summary();
}
