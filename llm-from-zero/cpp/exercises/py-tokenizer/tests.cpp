int main() {
    using Ids = std::vector<int>;
    const CharTokenizer tok("hello world");
    CHECK_EQ(tok.chars, (std::vector<char>{' ', 'd', 'e', 'h', 'l', 'o', 'r', 'w'}));
    CHECK_EQ(tok.vocab_size, 8);
    CHECK_EQ(tok.stoi.at('h'), 3);
    CHECK_EQ(tok.itos.at(3), 'h');
    CHECK_EQ(tok.stoi.size(), std::size_t{8});
    CHECK_EQ(tok.itos.size(), std::size_t{8});
    CHECK_EQ(tok.encode("hello"), std::optional<Ids>(Ids{3, 2, 4, 4, 5}));
    CHECK_EQ(tok.encode(""), std::optional<Ids>(Ids{}));
    CHECK_EQ(tok.decode({7, 5, 6, 4, 1}), std::string("world"));
    CHECK_EQ(tok.decode(tok.encode("low hero").value_or(Ids{})), std::string("low hero"));
    CHECK_EQ(tok.encode("help"), std::optional<Ids>());
    CHECK_EQ(CharTokenizer("").vocab_size, 0);
    CHECK_EQ(CharTokenizer("abba").chars, (std::vector<char>{'a', 'b'}));
    return lfz::summary();
}
