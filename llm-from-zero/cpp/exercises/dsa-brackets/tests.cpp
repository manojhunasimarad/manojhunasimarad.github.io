int main() {
    CHECK_EQ(balanced("([]{})"), true);
    CHECK_EQ(balanced("(]"), false);
    CHECK_EQ(balanced("(("), false);
    CHECK_EQ(balanced(""), true);
    CHECK_EQ(balanced("a(b)c]"), false);
    CHECK_EQ(balanced("{[()]}x"), true);
    return lfz::summary();
}
