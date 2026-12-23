int main() {
    CHECK_EQ(count_vowels("Hello World"), 3);
    CHECK_EQ(count_vowels("AEIOU"), 5);
    CHECK_EQ(count_vowels("xyz"), 0);
    CHECK_EQ(count_vowels(""), 0);
    return lfz::summary();
}
