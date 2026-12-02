int main() {
    using Grid = std::vector<std::vector<int>>;
    CHECK_NEAR(average_loss(Grid{{0, 2}, {1, 0}}, {0, 1, 0, 1}), 0.3269430843372421);
    CHECK_NEAR(average_loss(Grid(5, std::vector<int>(5, 0)), {0, 3, 1, 4, 2}), std::log(5.0));
    CHECK_NEAR(average_loss(Grid{{3, 1}, {0, 0}}, {0, 0}), -std::log(4.0 / 6.0));
    return lfz::summary();
}
