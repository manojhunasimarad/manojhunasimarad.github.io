int main() {
    CHECK_NEAR(celsius_to_fahrenheit(0), 32.0);
    CHECK_NEAR(celsius_to_fahrenheit(100), 212.0);
    CHECK_NEAR(celsius_to_fahrenheit(-40), -40.0);
    return lfz::summary();
}
