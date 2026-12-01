#pragma once

#include <cstdlib>
#include <fstream>
#include <memory>
#include <stdexcept>
#include <string>
#include <vector>

#if defined(_WIN32)
  #ifndef NOMINMAX
    #define NOMINMAX
  #endif
  // Prevents windows.h from pulling in the old winsock.h, which clashes with winsock2.h.
  #ifndef WIN32_LEAN_AND_MEAN
    #define WIN32_LEAN_AND_MEAN
  #endif
  #include <winsock2.h>
  #include <windows.h>
#else
  #include <dlfcn.h>
#endif

namespace smartlecture {

/**
 * Minimal ABI-compatible subset of PostgreSQL libpq.
 * Loaded dynamically at runtime from libpq.so.5 / libpq.5.dylib / libpq.dll
 * so the C++17 project compiles cleanly with standard g++ / clang++ / MSVC
 * without requiring system development header packages.
 */
struct PGconn;
struct PGresult;

enum ConnStatusType {
  CONNECTION_OK = 0,
  CONNECTION_BAD = 1
};

enum ExecStatusType {
  PGRES_EMPTY_QUERY = 0,
  PGRES_COMMAND_OK = 1,
  PGRES_TUPLES_OK = 2,
  PGRES_COPY_OUT = 3,
  PGRES_COPY_IN = 4,
  PGRES_BAD_RESPONSE = 5,
  PGRES_NONFATAL_ERROR = 6,
  PGRES_FATAL_ERROR = 7
};

class LibPq {
public:
  using FnConnectdb = PGconn* (*)(const char*);
  using FnStatus = ConnStatusType (*)(const PGconn*);
  using FnErrorMessage = char* (*)(const PGconn*);
  using FnFinish = void (*)(PGconn*);
  using FnExec = PGresult* (*)(PGconn*, const char*);
  using FnExecParams = PGresult* (*)(
      PGconn*, const char*, int, const unsigned int*,
      const char* const*, const int*, const int*, int);
  using FnResultStatus = ExecStatusType (*)(const PGresult*);
  using FnResultErrorMessage = char* (*)(const PGresult*);
  using FnNtuples = int (*)(const PGresult*);
  using FnNfields = int (*)(const PGresult*);
  using FnGetvalue = char* (*)(const PGresult*, int, int);
  using FnGetisnull = int (*)(const PGresult*, int, int);
  using FnClear = void (*)(PGresult*);

  FnConnectdb PQconnectdb = nullptr;
  FnStatus PQstatus = nullptr;
  FnErrorMessage PQerrorMessage = nullptr;
  FnFinish PQfinish = nullptr;
  FnExec PQexec = nullptr;
  FnExecParams PQexecParams = nullptr;
  FnResultStatus PQresultStatus = nullptr;
  FnResultErrorMessage PQresultErrorMessage = nullptr;
  FnNtuples PQntuples = nullptr;
  FnNfields PQnfields = nullptr;
  FnGetvalue PQgetvalue = nullptr;
  FnGetisnull PQgetisnull = nullptr;
  FnClear PQclear = nullptr;

  static const LibPq& instance() {
    static LibPq lib;
    return lib;
  }

private:
#if defined(_WIN32)
  HMODULE handle_ = nullptr;
#else
  void* handle_ = nullptr;
#endif

  template <typename T>
  void load_symbol(T& fn, const char* name) {
#if defined(_WIN32)
    fn = reinterpret_cast<T>(GetProcAddress(handle_, name));
#else
    fn = reinterpret_cast<T>(dlsym(handle_, name));
#endif
    if (!fn) {
      throw std::runtime_error(std::string("libpq symbol missing: ") + name);
    }
  }

  LibPq() {
#if defined(_WIN32)
    // 1. libpq.dll next to the .exe or anywhere on PATH.
    handle_ = LoadLibraryA("libpq.dll");
    // 2. A standard PostgreSQL for Windows installation. LOAD_WITH_ALTERED_SEARCH_PATH
    //    makes Windows also find libpq's companion DLLs (libssl, libcrypto, ...) in that folder.
    if (!handle_) {
      for (int version = 18; version >= 10 && !handle_; --version) {
        std::string dll = "C:\\Program Files\\PostgreSQL\\" + std::to_string(version) + "\\bin\\libpq.dll";
        handle_ = LoadLibraryExA(dll.c_str(), nullptr, LOAD_WITH_ALTERED_SEARCH_PATH);
      }
    }
    if (const char* custom = std::getenv("LIBPQ_PATH")) {
      if (!handle_ && *custom) handle_ = LoadLibraryExA(custom, nullptr, LOAD_WITH_ALTERED_SEARCH_PATH);
    }
#elif defined(__APPLE__)
    const char* candidates[] = {
      "libpq.5.dylib",
      "libpq.dylib",
      "/opt/homebrew/opt/libpq/lib/libpq.5.dylib",
      "/usr/local/opt/libpq/lib/libpq.5.dylib",
      nullptr
    };
    for (int i = 0; candidates[i]; ++i) {
      handle_ = dlopen(candidates[i], RTLD_LAZY);
      if (handle_) break;
    }
#else
    const char* candidates[] = {
      "libpq.so.5",
      "libpq.so",
      "/lib/x86_64-linux-gnu/libpq.so.5",
      "/usr/lib/x86_64-linux-gnu/libpq.so.5",
      nullptr
    };
    for (int i = 0; candidates[i]; ++i) {
      handle_ = dlopen(candidates[i], RTLD_LAZY);
      if (handle_) break;
    }
#endif
    if (!handle_) {
      throw std::runtime_error(
          "Could not load the PostgreSQL client library (libpq). On Windows, install PostgreSQL "
          "(64-bit) from postgresql.org or copy libpq.dll and its companion DLLs from "
          "C:\\Program Files\\PostgreSQL\\<version>\\bin next to smartlecture_cpp.exe.");
    }

    load_symbol(PQconnectdb, "PQconnectdb");
    load_symbol(PQstatus, "PQstatus");
    load_symbol(PQerrorMessage, "PQerrorMessage");
    load_symbol(PQfinish, "PQfinish");
    load_symbol(PQexec, "PQexec");
    load_symbol(PQexecParams, "PQexecParams");
    load_symbol(PQresultStatus, "PQresultStatus");
    load_symbol(PQresultErrorMessage, "PQresultErrorMessage");
    load_symbol(PQntuples, "PQntuples");
    load_symbol(PQnfields, "PQnfields");
    load_symbol(PQgetvalue, "PQgetvalue");
    load_symbol(PQgetisnull, "PQgetisnull");
    load_symbol(PQclear, "PQclear");
  }
};

/** RAII wrapper around PGresult*. */
class PgResult {
public:
  explicit PgResult(PGresult* res) : res_(res) {}
  ~PgResult() {
    if (res_) LibPq::instance().PQclear(res_);
  }

  PgResult(const PgResult&) = delete;
  PgResult& operator=(const PgResult&) = delete;
  PgResult(PgResult&& other) noexcept : res_(other.res_) { other.res_ = nullptr; }
  PgResult& operator=(PgResult&& other) noexcept {
    if (this != &other) {
      if (res_) LibPq::instance().PQclear(res_);
      res_ = other.res_;
      other.res_ = nullptr;
    }
    return *this;
  }

  int rows() const { return res_ ? LibPq::instance().PQntuples(res_) : 0; }
  int cols() const { return res_ ? LibPq::instance().PQnfields(res_) : 0; }
  bool is_null(int r, int c) const { return LibPq::instance().PQgetisnull(res_, r, c) != 0; }

  std::string str(int r, int c) const {
    if (is_null(r, c)) return "";
    const char* v = LibPq::instance().PQgetvalue(res_, r, c);
    return v ? std::string(v) : "";
  }

  int integer(int r, int c, int fallback = 0) const {
    if (is_null(r, c)) return fallback;
    try {
      return std::stoi(str(r, c));
    } catch (...) {
      return fallback;
    }
  }

  bool boolean(int r, int c) const {
    std::string v = str(r, c);
    return v == "t" || v == "true" || v == "1";
  }

private:
  PGresult* res_ = nullptr;
};

/** Loads DATABASE_URL from the environment or from .env / ../.env. */
inline std::string resolve_database_url() {
  if (const char* env = std::getenv("DATABASE_URL")) {
    if (*env) return std::string(env);
  }
  const char* paths[] = {".env", "../.env", nullptr};
  for (int i = 0; paths[i]; ++i) {
    std::ifstream f(paths[i]);
    if (!f.is_open()) continue;
    std::string line;
    while (std::getline(f, line)) {
      while (!line.empty() && (line.back() == '\r' || line.back() == '\n' || line.back() == ' ')) {
        line.pop_back();
      }
      if (line.rfind("DATABASE_URL=", 0) == 0) {
        std::string val = line.substr(13);
        if (val.size() >= 2 && ((val.front() == '"' && val.back() == '"') || (val.front() == '\'' && val.back() == '\''))) {
          val = val.substr(1, val.size() - 2);
        }
        if (!val.empty()) return val;
      }
    }
  }
  return "postgresql://postgres:postgres@127.0.0.1:5433/smartlecture";
}

/** RAII PostgreSQL connection with parameterized query execution. */
class PgClient {
public:
  explicit PgClient(const std::string& conninfo = resolve_database_url()) : conninfo_(conninfo) {
    const auto& pq = LibPq::instance();
    conn_ = pq.PQconnectdb(conninfo_.c_str());
    if (!conn_ || pq.PQstatus(conn_) != CONNECTION_OK) {
      std::string err = conn_ ? pq.PQerrorMessage(conn_) : "PQconnectdb returned null";
      if (conn_) pq.PQfinish(conn_);
      conn_ = nullptr;
      throw std::runtime_error("PostgreSQL connection failed: " + err);
    }
  }

  ~PgClient() {
    if (conn_) LibPq::instance().PQfinish(conn_);
  }

  PgClient(const PgClient&) = delete;
  PgClient& operator=(const PgClient&) = delete;

  PgResult exec(const std::string& sql) {
    const auto& pq = LibPq::instance();
    PGresult* raw = pq.PQexec(conn_, sql.c_str());
    return check_result(raw);
  }

  PgResult exec_params(const std::string& sql, const std::vector<std::string>& params) {
    const auto& pq = LibPq::instance();
    std::vector<const char*> ptrs;
    ptrs.reserve(params.size());
    for (const auto& p : params) {
      ptrs.push_back(p.c_str());
    }
    PGresult* raw = pq.PQexecParams(
        conn_,
        sql.c_str(),
        static_cast<int>(params.size()),
        nullptr,
        ptrs.empty() ? nullptr : ptrs.data(),
        nullptr,
        nullptr,
        0);
    return check_result(raw);
  }

  void begin() { exec("BEGIN"); }
  void commit() { exec("COMMIT"); }
  void rollback() {
    try {
      exec("ROLLBACK");
    } catch (...) {
    }
  }

  bool ping() {
    try {
      auto r = exec("SELECT 1");
      return r.rows() == 1;
    } catch (...) {
      return false;
    }
  }

private:
  std::string conninfo_;
  PGconn* conn_ = nullptr;

  PgResult check_result(PGresult* raw) {
    const auto& pq = LibPq::instance();
    if (!raw) {
      throw std::runtime_error(std::string("PostgreSQL query failed: ") + pq.PQerrorMessage(conn_));
    }
    ExecStatusType st = pq.PQresultStatus(raw);
    if (st != PGRES_COMMAND_OK && st != PGRES_TUPLES_OK) {
      std::string msg = pq.PQresultErrorMessage(raw);
      pq.PQclear(raw);
      throw std::runtime_error("PostgreSQL query error: " + msg);
    }
    return PgResult(raw);
  }
};

}  // namespace smartlecture
