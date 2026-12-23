// A tiny test helper for the C++ exercises. Portable C++17, no libraries beyond the standard library.
// Each check prints what was tested, what was expected and what your code returned, then a summary.
// The program's exit code is 0 only when every test passes.
#include <cmath>
#include <iostream>
#include <map>
#include <optional>
#include <sstream>
#include <string>
#include <utility>
#include <vector>

namespace lfz {
inline int passed = 0, failed = 0;

inline std::string show(const std::string& s) { return "\"" + s + "\""; }
inline std::string show(const char* s) { return show(std::string(s)); }
inline std::string show(bool b) { return b ? "true" : "false"; }
inline std::string show(char c) { return std::string("'") + c + "'"; }
// Declared first so that a vector of pairs, an optional vector or a map of vectors can all be shown.
template <typename T> std::string show(const T& v);
template <typename A, typename B> std::string show(const std::pair<A, B>& p);
template <typename T> std::string show(const std::optional<T>& o);
template <typename T> std::string show(const std::vector<T>& v);
template <typename K, typename V> std::string show(const std::map<K, V>& m);
template <typename A, typename B> std::string show(const std::pair<A, B>& p) { return "(" + show(p.first) + ", " + show(p.second) + ")"; }
template <typename T> std::string show(const std::optional<T>& o) { return o ? show(*o) : "nullopt (no value)"; }
template <typename T> std::string show(const std::vector<T>& v) {
  std::string out = "{";
  for (std::size_t i = 0; i < v.size(); ++i) out += (i ? ", " : "") + show(v[i]);
  return out + "}";
}
template <typename K, typename V> std::string show(const std::map<K, V>& m) {
  std::string out = "{";
  bool first = true;
  for (const auto& kv : m) { out += (first ? "" : ", ") + show(kv.first) + ": " + show(kv.second); first = false; }
  return out + "}";
}
template <typename T> std::string show(const T& v) { std::ostringstream o; o << v; return o.str(); }

template <typename A, typename B>
void check_eq(const std::string& what, const A& got, const B& want) {
  const bool ok = got == want;
  (ok ? passed : failed)++;
  std::cout << (ok ? "PASS  " : "FAIL  ") << what << "\n";
  if (!ok) std::cout << "      expected " << show(want) << "\n      got      " << show(got) << "\n";
}
inline void check_near(const std::string& what, double got, double want, double tol = 1e-9) {
  const bool ok = std::fabs(got - want) <= tol * (1.0 + std::fabs(want));
  (ok ? passed : failed)++;
  std::cout << (ok ? "PASS  " : "FAIL  ") << what << "\n";
  if (!ok) std::cout << "      expected " << want << "\n      got      " << got << "\n";
}
inline int summary() {
  std::cout << "\n" << passed << " of " << (passed + failed) << " tests passed.\n";
  if (failed) std::cout << "Read the first FAIL above: what did you expect your code to return, and why did it return something else?\n";
  return failed ? 1 : 0;
}
}  // namespace lfz

#define CHECK_EQ(expr, want) lfz::check_eq(#expr, (expr), (want))
#define CHECK_NEAR(expr, want) lfz::check_near(#expr, (expr), (want))
