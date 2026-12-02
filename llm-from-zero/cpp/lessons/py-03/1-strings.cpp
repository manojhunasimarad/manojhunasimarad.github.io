#include <cctype>
#include <iostream>
#include <string>

int main() {
    std::string s = "tokenizer";
    std::cout << s.size() << " " << s[0] << " " << s.back() << "\n";
    std::cout << s.substr(0, 5) << "\n";  // start at 0, take 5 characters

    std::string word = "Python";
    std::string lower = word;  // a copy: changing lower does not change word
    for (char& c : lower) {    // & means: the real character, so we can change it
        c = static_cast<char>(std::tolower(static_cast<unsigned char>(c)));
    }
    std::string backwards(word.rbegin(), word.rend());
    std::cout << lower << " " << word << " " << backwards << "\n";

    std::cout << std::boolalpha << (s.find("ken") != std::string::npos) << "\n";
}
