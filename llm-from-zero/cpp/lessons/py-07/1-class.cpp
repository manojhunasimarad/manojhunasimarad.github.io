#include <iostream>
#include <string>

class Counter {
public:
    explicit Counter(std::string name) : name_(name) {}  // the constructor
    void add(int n) { total_ += n; }
    int total() const { return total_; }  // const: does not change the object
    std::string name() const { return name_; }

private:
    std::string name_;
    int total_ = 0;
};

int main() {
    Counter steps("steps");
    steps.add(1200);
    steps.add(800);
    std::cout << steps.name() << ": " << steps.total() << "\n";
}
