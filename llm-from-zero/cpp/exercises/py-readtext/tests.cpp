int main() {
    { std::ofstream("note.txt") << "caf\xc3\xa9 one\ntwo\n"; }
    { std::ofstream("empty.txt"); }
    CHECK_EQ(read_text("note.txt"), std::string("caf\xc3\xa9 one\ntwo\n"));
    CHECK_EQ(read_text("note.txt").size(), std::size_t{14});
    CHECK_EQ(read_text("empty.txt"), std::string(""));
    return lfz::summary();
}
