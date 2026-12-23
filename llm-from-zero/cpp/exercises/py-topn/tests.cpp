int main() {
    using Items = std::vector<std::pair<std::string, int>>;
    const std::map<std::string, int> counts{{"a", 3}, {"b", 5}, {"c", 3}, {"d", 1}};
    CHECK_EQ(top_n(counts, 3), (Items{{"b", 5}, {"a", 3}, {"c", 3}}));
    CHECK_EQ(top_n(counts, 10), (Items{{"b", 5}, {"a", 3}, {"c", 3}, {"d", 1}}));
    CHECK_EQ(top_n({}, 2), Items{});
    return lfz::summary();
}
