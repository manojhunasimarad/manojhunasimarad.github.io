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
        std::set<char> seen(text.begin(), text.end());
        chars.assign(seen.begin(), seen.end());
        vocab_size = static_cast<int>(chars.size());
        for (int i = 0; i < vocab_size; ++i) {
            stoi[chars[i]] = i;
            itos[i] = chars[i];
        }
    }

    std::optional<std::vector<int>> encode(const std::string& s) const {
        std::vector<int> ids;
        for (char ch : s) {
            auto it = stoi.find(ch);
            if (it == stoi.end()) return std::nullopt;  // not in the vocabulary
            ids.push_back(it->second);
        }
        return ids;
    }

    std::string decode(const std::vector<int>& ids) const {
        std::string text;
        for (int id : ids) text += itos.at(id);
        return text;
    }
};
