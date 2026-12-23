int main() {
    CHECK_EQ(is_palindrome("A man, a plan, a canal: Panama"), true);
    CHECK_EQ(is_palindrome("race a car"), false);
    CHECK_EQ(is_palindrome(""), true);
    CHECK_EQ(is_palindrome("0P"), false);
    return lfz::summary();
}
