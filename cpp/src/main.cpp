#include "smartlecture.hpp"

#include <fstream>
#include <iomanip>
#include <iostream>
#include <limits>
#include <string>

using namespace smartlecture;

namespace {

std::string prompt_line(const std::string& label) {
  std::cout << label << ": ";
  std::string line;
  std::getline(std::cin, line);
  while (!line.empty() && (line.back() == '\r' || line.back() == '\n')) line.pop_back();
  return line;
}

int prompt_int(const std::string& label) {
  std::string s = prompt_line(label);
  return std::stoi(s);
}

void print_summary(SmartLectureEngine& engine) {
  auto s = engine.get_settings();
  auto r = engine.get_summary();
  std::cout << "\n========================================\n"
            << "  " << s.institution_name;
  if (!s.department_name.empty()) std::cout << " - " << s.department_name;
  std::cout << "\n  Time zone: " << s.timezone
            << " | Reminder: " << s.reminder_lead_minutes << "m"
            << " | Follow-up: " << s.follow_up_after_minutes << "m"
            << " | Escalate: " << s.escalate_after_minutes << "m\n"
            << "========================================\n"
            << "Courses: " << r.courses << " | Venues: " << r.venues << " | Class groups: " << r.class_groups << "\n"
            << "Users:   " << r.students << " students, " << r.lecturers << " lecturers, " << r.admins << " admins\n"
            << "Lectures: " << r.total_lectures << " total (" << r.confirmed << " confirmed, "
            << r.awaiting << " awaiting, " << r.cancelled << " cancelled, "
            << r.rescheduled << " rescheduled, " << r.venue_changed << " venue changed)\n"
            << "Alerts delivered: " << r.notifications_sent << "\n";
}

void print_courses(SmartLectureEngine& engine) {
  auto rows = engine.list_courses();
  std::cout << "\n--- Courses (" << rows.size() << ") ---\n";
  for (const auto& c : rows) {
    std::cout << "  [" << c.id << "] " << c.code << " - " << c.title << "\n";
  }
}

void print_venues(SmartLectureEngine& engine) {
  auto rows = engine.list_venues();
  std::cout << "\n--- Venues (" << rows.size() << ") ---\n";
  for (const auto& v : rows) {
    std::cout << "  [" << v.id << "] " << v.name;
    if (!v.location.empty()) std::cout << " (" << v.location << ")";
    if (v.capacity > 0) std::cout << " - seats " << v.capacity;
    std::cout << "\n";
  }
}

void print_groups(SmartLectureEngine& engine) {
  auto rows = engine.list_class_groups();
  std::cout << "\n--- Class Groups (" << rows.size() << ") ---\n";
  for (const auto& g : rows) {
    std::cout << "  [" << g.id << "] " << g.name;
    if (!g.programme.empty()) std::cout << " (" << g.programme << ")";
    std::cout << "\n";
  }
}

void print_users(SmartLectureEngine& engine) {
  auto rows = engine.list_users();
  std::cout << "\n--- Users (" << rows.size() << ") ---\n";
  for (const auto& u : rows) {
    std::cout << "  [" << u.id << "] " << u.name << " <" << u.email << "> [" << u.role << "]"
              << (u.active ? "" : " (INACTIVE)");
    if (!u.group_name.empty()) std::cout << " - " << u.group_name;
    std::cout << "\n";
  }
}

void print_lectures(SmartLectureEngine& engine, bool upcoming_only) {
  auto rows = engine.list_lectures(upcoming_only);
  std::cout << "\n--- " << (upcoming_only ? "Upcoming" : "All") << " Lectures (" << rows.size() << ") ---\n";
  for (const auto& l : rows) {
    std::cout << "  [" << l.id << "] " << l.starts_at << "-" << l.ends_at << " | "
              << l.course_code << " (" << l.course_title << ") | "
              << l.lecturer_name << " | " << l.venue_name << " | " << l.group_name
              << " | STATUS: " << l.status;
    if (!l.status_reason.empty()) std::cout << " (" << l.status_reason << ")";
    std::cout << "\n";
  }
}

void run_interactive(SmartLectureEngine& engine) {
  while (true) {
    std::cout << "\nSmartLecture C++17 Management Console (PostgreSQL)\n"
              << "  1. View institution summary & live counts\n"
              << "  2. List / Add courses\n"
              << "  3. List / Add venues\n"
              << "  4. List / Add class groups\n"
              << "  5. List users\n"
              << "  6. View scheduled lectures\n"
              << "  7. Schedule a new lecture (with clash detection)\n"
              << "  8. Lecturer: Confirm lecture availability\n"
              << "  9. Cancel a lecture (notifies class & office)\n"
              << " 10. Change lecture venue (notifies class & lecturer)\n"
              << " 11. Run 30-minute reminder & escalation scheduler now\n"
              << " 12. Send announcement to students/lecturers\n"
              << " 13. View recent audit trail\n"
              << " 14. Export timetable report to CSV\n"
              << "  0. Exit\n";

    std::string choice = prompt_line("Select option");
    if (choice == "0" || choice == "q" || choice == "quit") break;

    try {
      if (choice == "1") {
        print_summary(engine);
      } else if (choice == "2") {
        print_courses(engine);
        if (prompt_line("Add a new course? (y/n)") == "y") {
          std::string code = prompt_line("Course code (e.g. CSC 201)");
          std::string title = prompt_line("Course title");
          int id = engine.add_course(code, title);
          std::cout << "Added course ID " << id << ".\n";
        }
      } else if (choice == "3") {
        print_venues(engine);
        if (prompt_line("Add a new venue? (y/n)") == "y") {
          std::string name = prompt_line("Venue name (e.g. Lecture Hall A)");
          std::string loc = prompt_line("Location / Building");
          std::string cap_s = prompt_line("Seat capacity (optional, press Enter to skip)");
          int cap = cap_s.empty() ? 0 : std::stoi(cap_s);
          int id = engine.add_venue(name, loc, cap);
          std::cout << "Added venue ID " << id << ".\n";
        }
      } else if (choice == "4") {
        print_groups(engine);
        if (prompt_line("Add a new class group? (y/n)") == "y") {
          std::string name = prompt_line("Class group name (e.g. BSc CS Level 200)");
          std::string prog = prompt_line("Programme");
          int id = engine.add_class_group(name, prog);
          std::cout << "Added class group ID " << id << ".\n";
        }
      } else if (choice == "5") {
        print_users(engine);
      } else if (choice == "6") {
        print_lectures(engine, false);
      } else if (choice == "7") {
        print_courses(engine);
        int cid = prompt_int("Course ID");
        print_users(engine);
        int lid = prompt_int("Lecturer User ID");
        print_groups(engine);
        int gid = prompt_int("Class Group ID");
        print_venues(engine);
        int vid = prompt_int("Venue ID");
        std::string date = prompt_line("Date (YYYY-MM-DD)");
        std::string start = prompt_line("Start time (HH:MM, 24-hour)");
        std::string end = prompt_line("End time (HH:MM, 24-hour)");
        int new_id = engine.schedule_lecture(cid, lid, gid, vid, date, start, end);
        std::cout << "Scheduled lecture ID " << new_id << ".\n";
      } else if (choice == "8") {
        print_lectures(engine, true);
        int lid = prompt_int("Lecture ID to confirm");
        int actor = prompt_int("Confirming User ID (0 for system)");
        bool ok = engine.confirm_lecture(lid, actor);
        std::cout << (ok ? "Confirmed. Students have been notified.\n"
                         : "Could not confirm (already confirmed, cancelled, or not found).\n");
      } else if (choice == "9") {
        print_lectures(engine, true);
        int lid = prompt_int("Lecture ID to cancel");
        int actor = prompt_int("Acting User ID (0 for system)");
        std::string reason = prompt_line("Reason");
        bool ok = engine.cancel_lecture(lid, actor, reason);
        std::cout << (ok ? "Cancelled. Students and office have been notified.\n"
                         : "Could not cancel (already cancelled or not found).\n");
      } else if (choice == "10") {
        print_lectures(engine, true);
        int lid = prompt_int("Lecture ID");
        print_venues(engine);
        int vid = prompt_int("New Venue ID");
        int actor = prompt_int("Admin User ID (0 for system)");
        bool ok = engine.change_venue(lid, vid, actor);
        std::cout << (ok ? "Venue updated and notifications sent.\n" : "No change applied.\n");
      } else if (choice == "11") {
        auto res = engine.run_scheduler_tick();
        std::cout << "Scheduler check complete: reminders=" << res.reminders
                  << ", follow-ups=" << res.follow_ups
                  << ", escalations=" << res.escalations << "\n";
      } else if (choice == "12") {
        std::string audience = prompt_line("Audience (all / students / lecturers)");
        std::string title = prompt_line("Title");
        std::string body = prompt_line("Message");
        int count = engine.send_announcement(0, audience, title, body);
        std::cout << "Announcement sent to " << count << " recipient(s).\n";
      } else if (choice == "13") {
        auto events = engine.list_recent_events(25);
        std::cout << "\n--- Recent Audit Events (" << events.size() << ") ---\n";
        for (const auto& e : events) {
          std::cout << "  " << e.created_at << " | " << e.course_code << " [#" << e.lecture_id << "] "
                    << e.type << ": " << e.summary << "\n";
        }
      } else if (choice == "14") {
        std::string path = prompt_line("Output file path (e.g. smartlecture-report.csv)");
        if (path.empty()) path = "smartlecture-report.csv";
        std::ofstream out(path);
        out << engine.export_lectures_csv();
        std::cout << "Exported report to " << path << "\n";
      } else {
        std::cout << "Unknown option.\n";
      }
    } catch (const std::exception& ex) {
      std::cerr << "Error: " << ex.what() << "\n";
    }
  }
}

}  // namespace

int main(int argc, char** argv) {
  std::string conninfo = resolve_database_url();

  if (argc >= 2) {
    std::string mode = argv[1];
    if (mode == "--server") {
      int port = (argc >= 3) ? std::stoi(argv[2]) : 8080;
      return run_http_server(conninfo, port);
    }
    try {
      PgClient db(conninfo);
      SmartLectureEngine engine(db);

      if (mode == "--tick") {
        auto res = engine.run_scheduler_tick();
        std::cout << "{\"reminders\":" << res.reminders
                  << ",\"followUps\":" << res.follow_ups
                  << ",\"escalations\":" << res.escalations << "}\n";
        return 0;
      }
      if (mode == "--summary") {
        auto s = engine.get_settings();
        auto r = engine.get_summary();
        std::cout << "{\"institution\":\"" << json_escape(s.institution_name)
                  << "\",\"courses\":" << r.courses
                  << ",\"venues\":" << r.venues
                  << ",\"classGroups\":" << r.class_groups
                  << ",\"students\":" << r.students
                  << ",\"lecturers\":" << r.lecturers
                  << ",\"admins\":" << r.admins
                  << ",\"lectures\":" << r.total_lectures
                  << ",\"confirmed\":" << r.confirmed
                  << ",\"awaiting\":" << r.awaiting
                  << ",\"cancelled\":" << r.cancelled << "}\n";
        return 0;
      }
      if (mode == "--help" || mode == "-h") {
        std::cout << "Usage:\n"
                  << "  smartlecture_cpp                Interactive management console\n"
                  << "  smartlecture_cpp --tick         Run one 30-min reminder/escalation check (JSON)\n"
                  << "  smartlecture_cpp --summary      Print database summary (JSON)\n"
                  << "  smartlecture_cpp --server 8080  Start C++17 HTTP API + 30s background scheduler\n";
        return 0;
      }
      std::cerr << "Unknown option: " << mode << " (use --help)\n";
      return 1;
    } catch (const std::exception& ex) {
      std::cerr << "Fatal error: " << ex.what() << "\n";
      return 1;
    }
  }

  try {
    PgClient db(conninfo);
    SmartLectureEngine engine(db);
    print_summary(engine);
    run_interactive(engine);
    return 0;
  } catch (const std::exception& ex) {
    std::cerr << "Fatal error: " << ex.what() << "\n";
    return 1;
  }
}
