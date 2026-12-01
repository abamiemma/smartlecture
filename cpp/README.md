# SmartLecture C++17 Application (PostgreSQL)

A native C++17 backend engine, HTTP API server, and interactive management console that connects directly
to the **same PostgreSQL database** as the SmartLecture web application (`src/`).

## Features implemented in C++17

- **Direct PostgreSQL database link (`include/pg_client.hpp`)**: RAII wrapper around PostgreSQL's `libpq`
  with parameterized queries (`PQexecParams`) and transaction management (`BEGIN` / `COMMIT` / `ROLLBACK`).
- **Lecture & timetable engine (`src/smartlecture.cpp`)**:
  - Manage courses, venues, class groups, and users.
  - Schedule lectures with venue, lecturer, and class-group clash detection.
  - Lecturer availability confirmation, cancellation with reason, and venue changes.
  - Automated 30-minute reminder, follow-up reminder, and no-response escalation workflow.
  - Student/admin notifications, audit trail (`lecture_events`), and CSV report export.
- **Embedded HTTP REST server + background scheduler (`src/server.cpp`)**:
  - `GET /api/cpp/health`
  - `GET /api/cpp/summary`
  - `GET /api/cpp/lectures`
  - `POST /api/cpp/scheduler/tick`
  - Runs a background 30-second scheduler thread.
- **Interactive Console UI (`src/main.cpp`)**: Full menu-driven terminal application for managing the live
  PostgreSQL database directly from C++.

## Building

### Windows with Code::Blocks (recommended for Windows)

1. Install **Code::Blocks with the bundled MinGW compiler** (`codeblocks-XX.XXmingw-setup.exe`, 64-bit).
2. Install **PostgreSQL for Windows (64-bit)** from postgresql.org so `libpq.dll` exists in
   `C:\Program Files\PostgreSQL\<version>\bin`. The program finds it there automatically.
3. In Code::Blocks: **File → Open → `cpp/SmartLecture.cbp`**.
4. Choose the **Release** target in the toolbar and press **F9** (Build and run).
5. The program reads `DATABASE_URL` from `../.env` (the project's main `.env` file).

The Release build creates `cpp/smartlecture_cpp.exe`, which the website's Settings page uses automatically.

### Linux / macOS / WSL (GCC or Clang)

```bash
cd cpp
make
```

Requires `libpq` installed at runtime (included with PostgreSQL client, e.g. `sudo apt install libpq5`).

### Windows (MinGW-w64 / MSYS2 / Visual Studio)

Ensure `libpq.dll` (from the PostgreSQL Windows installer's `bin/` directory) is in your `PATH`, then:

```powershell
cd cpp
g++ -std=c++17 -O2 -Iinclude src/main.cpp src/smartlecture.cpp src/server.cpp -o smartlecture_cpp.exe -lws2_32
```

Or with CMake:

```powershell
cd cpp
cmake -B build
cmake --build build --config Release
```

## Running

The binary reads `DATABASE_URL` from your environment or automatically from `../.env`:

```bash
# 1. Interactive console management app
./smartlecture_cpp

# 2. Run one 30-minute reminder/escalation check (JSON output)
./smartlecture_cpp --tick

# 3. Print live PostgreSQL summary (JSON output)
./smartlecture_cpp --summary

# 4. Run the C++17 HTTP API + background 30-second scheduler on port 8080
./smartlecture_cpp --server 8080
```
