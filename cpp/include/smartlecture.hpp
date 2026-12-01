#pragma once

#include <string>
#include <vector>
#include "pg_client.hpp"

namespace smartlecture {

struct InstitutionSettings {
  std::string institution_name;
  std::string department_name;
  std::string timezone;
  int reminder_lead_minutes = 30;
  int follow_up_after_minutes = 10;
  int escalate_after_minutes = 20;
};

struct Course {
  int id = 0;
  std::string code;
  std::string title;
};

struct Venue {
  int id = 0;
  std::string name;
  std::string location;
  int capacity = 0;
};

struct ClassGroup {
  int id = 0;
  std::string name;
  std::string programme;
};

struct User {
  int id = 0;
  std::string name;
  std::string email;
  std::string role;
  std::string identifier;
  std::string group_name;
  bool active = true;
};

struct LectureRecord {
  int id = 0;
  std::string course_code;
  std::string course_title;
  std::string lecturer_name;
  std::string group_name;
  std::string venue_name;
  std::string starts_at;
  std::string ends_at;
  std::string status;
  std::string status_reason;
  bool confirmed = false;
  bool escalated = false;
};

struct AuditEvent {
  int id = 0;
  int lecture_id = 0;
  std::string course_code;
  std::string type;
  std::string summary;
  std::string created_at;
};

struct SchedulerResult {
  int reminders = 0;
  int follow_ups = 0;
  int escalations = 0;
};

struct SummaryReport {
  int courses = 0;
  int venues = 0;
  int class_groups = 0;
  int students = 0;
  int lecturers = 0;
  int admins = 0;
  int total_lectures = 0;
  int confirmed = 0;
  int awaiting = 0;
  int cancelled = 0;
  int rescheduled = 0;
  int venue_changed = 0;
  int notifications_sent = 0;
};

class SmartLectureEngine {
public:
  explicit SmartLectureEngine(PgClient& db) : db_(db) {}

  InstitutionSettings get_settings();
  SummaryReport get_summary();

  std::vector<Course> list_courses();
  int add_course(const std::string& code, const std::string& title);

  std::vector<Venue> list_venues();
  int add_venue(const std::string& name, const std::string& location, int capacity);

  std::vector<ClassGroup> list_class_groups();
  int add_class_group(const std::string& name, const std::string& programme);

  std::vector<User> list_users(const std::string& role_filter = "");
  bool set_user_active(int user_id, bool active);

  std::vector<LectureRecord> list_lectures(bool upcoming_only = false);
  int schedule_lecture(
      int course_id,
      int lecturer_id,
      int class_group_id,
      int venue_id,
      const std::string& date_yyyy_mm_dd,
      const std::string& start_hh_mm,
      const std::string& end_hh_mm);

  bool confirm_lecture(int lecture_id, int actor_id);
  bool cancel_lecture(int lecture_id, int actor_id, const std::string& reason);
  bool change_venue(int lecture_id, int new_venue_id, int actor_id);

  SchedulerResult run_scheduler_tick();

  int send_announcement(int author_id, const std::string& audience, const std::string& title, const std::string& body);
  std::vector<AuditEvent> list_recent_events(int limit = 25);
  std::string export_lectures_csv();

private:
  PgClient& db_;

  void notify_users(
      const std::vector<int>& user_ids,
      int lecture_id,
      const std::string& kind,
      const std::string& title,
      const std::string& body);

  void log_event(int lecture_id, int actor_id, const std::string& type, const std::string& summary);
  std::vector<int> class_student_ids(int class_group_id);
  std::vector<int> active_admin_ids();
};

std::string json_escape(const std::string& s);

/** Starts the C++17 HTTP REST server + background 30-second scheduler thread. */
int run_http_server(const std::string& conninfo, int port);

}  // namespace smartlecture
