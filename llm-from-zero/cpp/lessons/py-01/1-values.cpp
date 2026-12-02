#include <iostream>
#include <string>

int main() {
    double temperature = 21.5;  // a double: a number with a decimal point
    int count = 3;              // an int: a whole number
    std::string name = "Asha";  // text
    bool ready = true;          // true or false
    std::cout << temperature << " " << count << " " << name << " " << ready << "\n";
    std::cout << std::boolalpha << ready << "\n";  // print bools as words
}
