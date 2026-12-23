#include <fstream>
#include <sstream>
#include <string>

std::string read_text(const std::string& path) {
    std::ifstream in(path);
    std::ostringstream all;
    all << in.rdbuf();
    return all.str();
}
