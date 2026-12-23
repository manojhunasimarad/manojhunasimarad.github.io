long long count_ways(int n) {
    long long a = 1, b = 1;  // ways to reach step 0 and step 1
    for (int i = 0; i < n; ++i) {
        const long long next = a + b;
        a = b;
        b = next;
    }
    return a;
}
