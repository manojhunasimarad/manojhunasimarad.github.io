#include <stack>
#include <string>

bool balanced(const std::string& s) {
    std::stack<char> open;
    for (char ch : s) {
        if (ch == '(' || ch == '[' || ch == '{') {
            open.push(ch);
        } else if (ch == ')' || ch == ']' || ch == '}') {
            const char want = ch == ')' ? '(' : ch == ']' ? '[' : '{';
            if (open.empty() || open.top() != want) return false;
            open.pop();
        }
    }
    return open.empty();
}
