# SmartLecture

An automated lecture notification, lecturer confirmation and timetable scheduling platform for tertiary
institutions. Built as a production web application (**Next.js + PostgreSQL + Drizzle ORM**) paired with
a native **C++17 PostgreSQL application** (`cpp/`) that shares the exact same database.

## Architecture

- **Web portal (`src/`)**: Mobile-friendly web interface for **Students**, **Lecturers**, and the
  **Timetable Office (Administrators)** with role-based access control, clash detection, live status
  updates, announcements, audit logs, and CSV reports.
- **PostgreSQL database (`src/db/schema.ts`, `drizzle/`)**: Single relational database storing institution
  settings, programmes/class groups, courses, venues, users, sessions, scheduled lectures, audit events,
  notifications, and announcements.
- **C++17 Application & Engine (`cpp/`)**: Native C++17 program linked directly to PostgreSQL via `libpq`:
  - Interactive C++17 management console (`./cpp/smartlecture_cpp`)
  - Transactional 30-minute reminder, follow-up & escalation scheduler (`./cpp/smartlecture_cpp --tick`)
  - Embedded C++17 HTTP REST server + background 30s scheduler thread (`./cpp/smartlecture_cpp --server 8080`)
  - Automatically invoked by the admin Settings **Run reminder check now** action when compiled.

## Roles

| Role | Sees | Can do |
| --- | --- | --- |
| Student | Lectures of their own class group | View status, timetable, alerts, change history |
| Lecturer | Lectures assigned to them | Confirm availability, report inability to attend, suggest a new time |
| Timetable office (admin) | Everything | First-time setup, manage people, catalogue, timetable, announcements, reports, settings |

Access is enforced on the server in every page, action and API route.

## First-time setup (no demo accounts)

On a fresh database with no users, opening the web app shows the **Set up your institution** screen:

1. Enter your **Institution name**, **Department / Programme**, **Time zone**, and optional **Student email domain**.
2. Create your primary **Administrator account** (name, email, staff ID, password).
3. Once signed in, follow the 3-step onboarding checklist on the Overview page:
   - **Catalogue**: add courses, venues, and class groups.
   - **People**: create lecturer accounts (students can self-register at `/register` or be added by an admin).
   - **Timetable**: add single lectures, multi-week series, or paste CSV rows.

## Running locally on your computer

You need **Node.js 20+** and **PostgreSQL 15+** (or **Docker Desktop** to start PostgreSQL in one command).

### 1. Start PostgreSQL

- **With Docker Desktop:**
  ```bash
  docker compose up -d
  ```
- **Or with local PostgreSQL:** create a database named `smartlecture`:
  ```bash
  createdb smartlecture
  ```

### 2. Configure `.env`

```bash
cp .env.example .env
```
Edit `DATABASE_URL` in `.env` if your PostgreSQL uses a different password or port.

### 3. Install and run the web application

```bash
npm install
npm run dev
```
Open **http://localhost:3000** and complete the first-time institution setup.

For a production build locally, run `npm run build` followed by `npm run start`.

### 4. Build and run the C++17 application

See `cpp/README.md` for full details:

```bash
# Linux / macOS / WSL
cd cpp
make
./smartlecture_cpp            # Interactive C++ console linked to PostgreSQL
./smartlecture_cpp --tick     # Run one 30-minute reminder/escalation check
./smartlecture_cpp --server 8080  # Run C++17 HTTP API + 30s scheduler
```

On Windows (with MinGW g++ and PostgreSQL's `libpq.dll` in `PATH`):

```powershell
cd cpp
g++ -std=c++17 -O2 -Iinclude src/main.cpp src/smartlecture.cpp src/server.cpp -o smartlecture_cpp.exe -lws2_32
.\smartlecture_cpp.exe
```

## Cloud / institutional hosting

### Option 1: Railway or Render (long-lived Node host)
1. Push this project to GitHub.
2. Provision a **PostgreSQL** database and copy its `DATABASE_URL`.
3. Create a Web Service with build command `npm install && npm run build`, start command `npm run start`,
   and environment variables `DATABASE_URL`, `INSTITUTION_TIMEZONE`, and `SESSION_COOKIE_SAMESITE=lax`.

### Option 2: University Linux server / VPS (Ubuntu + PM2 + Caddy/Nginx)
1. Install Node.js 22+, PostgreSQL, and `g++ make libpq5`.
2. Create `.env` with `DATABASE_URL` and `SESSION_COOKIE_SAMESITE=lax`.
3. Run `npm install && npm run build`, optionally `make -C cpp`, and start with `npx pm2 start npm --name smartlecture -- start`.
4. Serve behind Caddy or Nginx with HTTPS.

### Option 3: Vercel (serverless) + Neon/Supabase PostgreSQL
Set `DATABASE_URL`, `SESSION_COOKIE_SAMESITE=lax`, and `CRON_SECRET`, then trigger
`GET https://your-domain/api/cron/tick` every minute with header `Authorization: Bearer <CRON_SECRET>`.
