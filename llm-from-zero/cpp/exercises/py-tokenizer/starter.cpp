#include <map>
#include <optional>
#include <set>
#include <string>
#include <vector>

class CharTokenizer {
public:
    std::vector<char> chars;
    int vocab_size = 0;
    std::map<char, int> stoi;
    std::map<int, char> itos;

    explicit CharTokenizer(const std::string& text) {
        (void)text;  // replace: build chars, vocab_size, stoi and itos
    }

    std::optional<std::vector<int>> encode(const std::string& s) const {
        (void)s;
        return std::nullopt;  // replace: the ids, or std::nullopt for an unknown character
    }

    std::string decode(const std::vector<int>& ids) const {
        (void)ids;
        return "";  // replace: the text for these ids
    }
};
