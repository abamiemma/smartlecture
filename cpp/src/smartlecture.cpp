#include "smartlecture.hpp"

#include <algorithm>
#include <cctype>
#include <cstdio>
#include <sstream>
#include <stdexcept>

namespace smartlecture {

namespace {

std::string to_upper(std::string s) {
  std::transform(s.begin(), s.end(), s.begin(), [](unsigned char c) { return static_cast<char>(std::toupper(c)); });
  return s;
}

std::string csv_cell(const std::string& v) {
  std::string out = v;
  if (!out.empty() && (out[0] == '=' || out[0] == '+' || out[0] == '-' || out[0] == '@')) {
    out = "'" + out;
  }
  std::string quoted = "\"";
  for (char c : out) {
    if (c == '"') quoted += "\"\"";
    else quoted += c;
  }
  quoted += "\"";
  return quoted;
}

}  // namespace

std::string json_escape(const std::string& s) {
  std::string out;
  out.reserve(s.size() + 8);
  for (unsigned char c : s) {
    switch (c) {
      case '"': out += "\\\""; break;
      case '\\': out += "\\\\"; break;
      case '\b': out += "\\b"; break;
      case '\f': out += "\\f"; break;
      case '\n': out += "\\n"; break;
      case '\r': out += "\\r"; break;
      case '\t': out += "\\t"; break;
      default:
        if (c < 0x20) {
          char buf[8];
          std::snprintf(buf, sizeof(buf), "\\u%04x", c);
          out += buf;
        } else {
          out += static_cast<char>(c);
        }
    }
  }
  return out;
}

InstitutionSettings SmartLectureEngine::get_settings() {
  auto r = db_.exec(
      "SELECT institution_name, department_name, timezone, "
      "reminder_lead_minutes, follow_up_after_minutes, escalate_after_minutes "
      "FROM settings WHERE id = 1");
  InstitutionSettings s;
  if (r.rows() > 0) {
    s.institution_name = r.str(0, 0);
    s.department_name = r.str(0, 1);
    s.timezone = r.str(0, 2);
    s.reminder_lead_minutes = r.integer(0, 3, 30);
    s.follow_up_after_minutes = r.integer(0, 4, 10);
    s.escalate_after_minutes = r.integer(0, 5, 20);
  } else {
    s.institution_name = "SmartLecture";
    s.timezone = "UTC";
  }
  return s;
}

SummaryReport SmartLectureEngine::get_summary() {
  auto r = db_.exec(
      "SELECT "
      "(SELECT count(*) FROM courses), "
      "(SELECT count(*) FROM venues), "
      "(SELECT count(*) FROM class_groups), "
      "(SELECT count(*) FROM users WHERE role = 'student' AND active = true), "
      "(SELECT count(*) FROM users WHERE role = 'lecturer' AND active = true), "
      "(SELECT count(*) FROM users WHERE role = 'admin' AND active = true), "
      "(SELECT count(*) FROM lectures), "
      "(SELECT count(*) FROM lectures WHERE status = 'confirmed'), "
      "(SELECT count(*) FROM lectures WHERE status = 'awaiting'), "
      "(SELECT count(*) FROM lectures WHERE status = 'cancelled'), "
      "(SELECT count(*) FROM lectures WHERE status = 'rescheduled'), "
      "(SELECT count(*) FROM lectures WHERE status = 'venue_changed'), "
      "(SELECT count(*) FROM notifications)");
  SummaryReport rep;
  if (r.rows() > 0) {
    rep.courses = r.integer(0, 0);
    rep.venues = r.integer(0, 1);
    rep.class_groups = r.integer(0, 2);
    rep.students = r.integer(0, 3);
    rep.lecturers = r.integer(0, 4);
    rep.admins = r.integer(0, 5);
    rep.total_lectures = r.integer(0, 6);
    rep.confirmed = r.integer(0, 7);
    rep.awaiting = r.integer(0, 8);
    rep.cancelled = r.integer(0, 9);
    rep.rescheduled = r.integer(0, 10);
    rep.venue_changed = r.integer(0, 11);
    rep.notifications_sent = r.integer(0, 12);
  }
  return rep;
}

std::vector<Course> SmartLectureEngine::list_courses() {
  auto r = db_.exec("SELECT id, code, title FROM courses ORDER BY code");
  std::vector<Course> out;
  out.reserve(r.rows());
  for (int i = 0; i < r.rows(); ++i) {
    out.push_back({r.integer(i, 0), r.str(i, 1), r.str(i, 2)});
  }
  return out;
}

int SmartLectureEngine::add_course(const std::string& code, const std::string& title) {
  auto r = db_.exec_params(
      "INSERT INTO courses (code, title) VALUES ($1, $2) RETURNING id",
      {to_upper(code), title});
  return r.integer(0, 0);
}

std::vector<Venue> SmartLectureEngine::list_venues() {
  auto r = db_.exec("SELECT id, name, location, COALESCE(capacity, 0) FROM venues ORDER BY name");
  std::vector<Venue> out;
  out.reserve(r.rows());
  for (int i = 0; i < r.rows(); ++i) {
    out.push_back({r.integer(i, 0), r.str(i, 1), r.str(i, 2), r.integer(i, 3)});
  }
  return out;
}

int SmartLectureEngine::add_venue(const std::string& name, const std::string& location, int capacity) {
  if (capacity > 0) {
    auto r = db_.exec_params(
        "INSERT INTO venues (name, location, capacity) VALUES ($1, $2, $3::int) RETURNING id",
        {name, location, std::to_string(capacity)});
    return r.integer(0, 0);
  }
  auto r = db_.exec_params(
      "INSERT INTO venues (name, location, capacity) VALUES ($1, $2, NULL) RETURNING id",
      {name, location});
  return r.integer(0, 0);
}

std::vector<ClassGroup> SmartLectureEngine::list_class_groups() {
  auto r = db_.exec("SELECT id, name, programme FROM class_groups ORDER BY name");
  std::vector<ClassGroup> out;
  out.reserve(r.rows());
  for (int i = 0; i < r.rows(); ++i) {
    out.push_back({r.integer(i, 0), r.str(i, 1), r.str(i, 2)});
  }
  return out;
}

int SmartLectureEngine::add_class_group(const std::string& name, const std::string& programme) {
  auto r = db_.exec_params(
      "INSERT INTO class_groups (name, programme) VALUES ($1, $2) RETURNING id",
      {name, programme});
  return r.integer(0, 0);
}

std::vector<User> SmartLectureEngine::list_users(const std::string& role_filter) {
  std::string sql =
      "SELECT u.id, u.name, u.email, u.role::text, COALESCE(u.identifier, ''), "
      "COALESCE(g.name, ''), u.active "
      "FROM users u LEFT JOIN class_groups g ON g.id = u.class_group_id ";
  PgResult r = role_filter.empty()
                   ? db_.exec(sql + "ORDER BY u.role, u.name")
                   : db_.exec_params(sql + "WHERE u.role::text = $1 ORDER BY u.name", {role_filter});
  std::vector<User> out;
  out.reserve(r.rows());
  for (int i = 0; i < r.rows(); ++i) {
    out.push_back({
        r.integer(i, 0),
        r.str(i, 1),
        r.str(i, 2),
        r.str(i, 3),
        r.str(i, 4),
        r.str(i, 5),
        r.boolean(i, 6),
    });
  }
  return out;
}

bool SmartLectureEngine::set_user_active(int user_id, bool active) {
  auto r = db_.exec_params(
      "UPDATE users SET active = $1::boolean WHERE id = $2::int RETURNING id",
      {active ? "true" : "false", std::to_string(user_id)});
  if (r.rows() > 0 && !active) {
    db_.exec_params("DELETE FROM sessions WHERE user_id = $1::int", {std::to_string(user_id)});
  }
  return r.rows() > 0;
}

std::vector<LectureRecord> SmartLectureEngine::list_lectures(bool upcoming_only) {
  auto s = get_settings();
  std::string sql =
      "SELECT l.id, c.code, c.title, u.name, g.name, v.name, "
      "to_char(l.starts_at AT TIME ZONE $1, 'YYYY-MM-DD HH24:MI'), "
      "to_char(l.ends_at AT TIME ZONE $1, 'HH24:MI'), "
      "l.status::text, COALESCE(l.status_reason, ''), "
      "(l.lecturer_confirmed_at IS NOT NULL), (l.escalated_at IS NOT NULL) "
      "FROM lectures l "
      "JOIN courses c ON c.id = l.course_id "
      "JOIN users u ON u.id = l.lecturer_id "
      "JOIN class_groups g ON g.id = l.class_group_id "
      "JOIN venues v ON v.id = l.venue_id ";
  if (upcoming_only) {
    sql += "WHERE l.ends_at > now() ";
  }
  sql += "ORDER BY l.starts_at ASC, l.id ASC LIMIT 100";

  auto r = db_.exec_params(sql, {s.timezone});
  std::vector<LectureRecord> out;
  out.reserve(r.rows());
  for (int i = 0; i < r.rows(); ++i) {
    out.push_back({
        r.integer(i, 0),
        r.str(i, 1),
        r.str(i, 2),
        r.str(i, 3),
        r.str(i, 4),
        r.str(i, 5),
        r.str(i, 6),
        r.str(i, 7),
        r.str(i, 8),
        r.str(i, 9),
        r.boolean(i, 10),
        r.boolean(i, 11),
    });
  }
  return out;
}

int SmartLectureEngine::schedule_lecture(
    int course_id,
    int lecturer_id,
    int class_group_id,
    int venue_id,
    const std::string& date_yyyy_mm_dd,
    const std::string& start_hh_mm,
    const std::string& end_hh_mm) {
  auto s = get_settings();
  std::string start_ts = date_yyyy_mm_dd + " " + start_hh_mm;
  std::string end_ts = date_yyyy_mm_dd + " " + end_hh_mm;

  db_.begin();
  try {
    // Clash validation: no overlapping venue, lecturer, or class group.
    auto clash = db_.exec_params(
        "SELECT c.code, v.name, u.name, g.name "
        "FROM lectures l "
        "JOIN courses c ON c.id = l.course_id "
        "JOIN venues v ON v.id = l.venue_id "
        "JOIN users u ON u.id = l.lecturer_id "
        "JOIN class_groups g ON g.id = l.class_group_id "
        "WHERE l.status <> 'cancelled' "
        "  AND l.starts_at < ($2::timestamp AT TIME ZONE $3) "
        "  AND l.ends_at > ($1::timestamp AT TIME ZONE $3) "
        "  AND (l.venue_id = $4::int OR l.lecturer_id = $5::int OR l.class_group_id = $6::int) "
        "LIMIT 1",
        {
            start_ts,
            end_ts,
            s.timezone,
            std::to_string(venue_id),
            std::to_string(lecturer_id),
            std::to_string(class_group_id),
        });
    if (clash.rows() > 0) {
      throw std::runtime_error(
          "Timetable clash with existing lecture " + clash.str(0, 0) + " (" + clash.str(0, 1) +
          ", " + clash.str(0, 2) + ", " + clash.str(0, 3) + ").");
    }

    auto inserted = db_.exec_params(
        "INSERT INTO lectures (course_id, lecturer_id, class_group_id, venue_id, starts_at, ends_at) "
        "VALUES ($1::int, $2::int, $3::int, $4::int, ($5::timestamp AT TIME ZONE $7), ($6::timestamp AT TIME ZONE $7)) "
        "RETURNING id",
        {
            std::to_string(course_id),
            std::to_string(lecturer_id),
            std::to_string(class_group_id),
            std::to_string(venue_id),
            start_ts,
            end_ts,
            s.timezone,
        });
    int lecture_id = inserted.integer(0, 0);
    log_event(lecture_id, 0, "created", "Scheduled via SmartLecture C++ engine.");
    db_.commit();
    return lecture_id;
  } catch (...) {
    db_.rollback();
    throw;
  }
}

bool SmartLectureEngine::confirm_lecture(int lecture_id, int actor_id) {
  auto s = get_settings();
  db_.begin();
  try {
    auto updated = db_.exec_params(
        "UPDATE lectures SET status = 'confirmed', lecturer_confirmed_at = now(), "
        "status_reason = NULL, updated_at = now() "
        "WHERE id = $1::int AND status <> 'cancelled' AND lecturer_confirmed_at IS NULL "
        "RETURNING class_group_id",
        {std::to_string(lecture_id)});
    if (updated.rows() == 0) {
      db_.rollback();
      return false;
    }
    int group_id = updated.integer(0, 0);

    auto info = db_.exec_params(
        "SELECT c.code, c.title, u.name, v.name, "
        "to_char(l.starts_at AT TIME ZONE $2, 'Dy DD Mon, HH24:MI'), "
        "to_char(l.ends_at AT TIME ZONE $2, 'HH24:MI') "
        "FROM lectures l "
        "JOIN courses c ON c.id = l.course_id "
        "JOIN users u ON u.id = l.lecturer_id "
        "JOIN venues v ON v.id = l.venue_id "
        "WHERE l.id = $1::int",
        {std::to_string(lecture_id), s.timezone});

    std::string code = info.str(0, 0);
    std::string title = info.str(0, 1);
    std::string lecturer = info.str(0, 2);
    std::string venue = info.str(0, 3);
    std::string when = info.str(0, 4) + "-" + info.str(0, 5);

    log_event(lecture_id, actor_id, "confirmed", lecturer + " confirmed availability (via C++ engine).");
    notify_users(
        class_student_ids(group_id),
        lecture_id,
        "confirmed",
        "Confirmed: " + code,
        lecturer + " has confirmed " + code + " " + title + ". " + when + " in " + venue + ".");

    db_.commit();
    return true;
  } catch (...) {
    db_.rollback();
    throw;
  }
}

bool SmartLectureEngine::cancel_lecture(int lecture_id, int actor_id, const std::string& reason) {
  auto s = get_settings();
  db_.begin();
  try {
    auto updated = db_.exec_params(
        "UPDATE lectures SET status = 'cancelled', status_reason = $2, "
        "lecturer_confirmed_at = NULL, updated_at = now() "
        "WHERE id = $1::int AND status <> 'cancelled' "
        "RETURNING class_group_id",
        {std::to_string(lecture_id), reason});
    if (updated.rows() == 0) {
      db_.rollback();
      return false;
    }
    int group_id = updated.integer(0, 0);

    auto info = db_.exec_params(
        "SELECT c.code, c.title, v.name, "
        "to_char(l.starts_at AT TIME ZONE $2, 'Dy DD Mon, HH24:MI') "
        "FROM lectures l "
        "JOIN courses c ON c.id = l.course_id "
        "JOIN venues v ON v.id = l.venue_id "
        "WHERE l.id = $1::int",
        {std::to_string(lecture_id), s.timezone});

    std::string code = info.str(0, 0);
    std::string title = info.str(0, 1);
    std::string venue = info.str(0, 2);
    std::string when = info.str(0, 3);

    log_event(lecture_id, actor_id, "cancelled", "Lecture cancelled (via C++ engine). Reason: " + reason);
    notify_users(
        class_student_ids(group_id),
        lecture_id,
        "cancelled",
        "Cancelled: " + code,
        code + " " + title + " (" + when + ", " + venue + ") will not take place. Reason: " + reason);
    notify_users(
        active_admin_ids(),
        lecture_id,
        "cancelled",
        "Lecture cancelled: " + code,
        code + " (" + when + ") was cancelled. Reason: " + reason);

    db_.commit();
    return true;
  } catch (...) {
    db_.rollback();
    throw;
  }
}

bool SmartLectureEngine::change_venue(int lecture_id, int new_venue_id, int actor_id) {
  db_.begin();
  try {
    auto cur = db_.exec_params(
        "SELECT l.venue_id, l.class_group_id, l.lecturer_id, l.status::text, v.name, c.code, c.title "
        "FROM lectures l "
        "JOIN venues v ON v.id = l.venue_id "
        "JOIN courses c ON c.id = l.course_id "
        "WHERE l.id = $1::int",
        {std::to_string(lecture_id)});
    if (cur.rows() == 0) {
      db_.rollback();
      return false;
    }
    int old_venue_id = cur.integer(0, 0);
    if (old_venue_id == new_venue_id) {
      db_.rollback();
      return false;
    }
    int group_id = cur.integer(0, 1);
    int lecturer_id = cur.integer(0, 2);
    std::string status = cur.str(0, 3);
    std::string old_venue = cur.str(0, 4);
    std::string code = cur.str(0, 5);
    std::string title = cur.str(0, 6);

    auto nv = db_.exec_params("SELECT name FROM venues WHERE id = $1::int", {std::to_string(new_venue_id)});
    if (nv.rows() == 0) {
      throw std::runtime_error("Venue not found.");
    }
    std::string new_venue = nv.str(0, 0);

    std::string next_status = (status == "awaiting") ? "awaiting" : "venue_changed";
    db_.exec_params(
        "UPDATE lectures SET venue_id = $2::int, previous_venue_id = $3::int, "
        "status = $4::lecture_status, updated_at = now() WHERE id = $1::int",
        {std::to_string(lecture_id), std::to_string(new_venue_id), std::to_string(old_venue_id), next_status});

    log_event(
        lecture_id,
        actor_id,
        "venue_changed",
        "Venue changed from " + old_venue + " to " + new_venue + " (via C++ engine).");

    auto recipients = class_student_ids(group_id);
    recipients.push_back(lecturer_id);
    notify_users(
        recipients,
        lecture_id,
        "venue_changed",
        "Venue changed: " + code + " is now in " + new_venue,
        code + " " + title + " has moved from " + old_venue + " to " + new_venue + ".");

    db_.commit();
    return true;
  } catch (...) {
    db_.rollback();
    throw;
  }
}

SchedulerResult SmartLectureEngine::run_scheduler_tick() {
  auto s = get_settings();
  SchedulerResult res;

  db_.begin();
  try {
    // 1. 30-minute automatic reminders
    auto due = db_.exec_params(
        "UPDATE lectures "
        "SET reminder_sent_at = now(), "
        "    status = CASE WHEN lecturer_confirmed_at IS NULL THEN 'awaiting'::lecture_status ELSE status END, "
        "    updated_at = now() "
        "WHERE reminder_sent_at IS NULL "
        "  AND status <> 'cancelled' "
        "  AND starts_at <= now() + ($1::int * interval '1 minute') "
        "  AND starts_at > now() "
        "RETURNING id",
        {std::to_string(s.reminder_lead_minutes)});

    for (int i = 0; i < due.rows(); ++i) {
      int lid = due.integer(i, 0);
      auto info = db_.exec_params(
          "SELECT c.code, c.title, u.id, u.name, l.class_group_id, g.name, v.name, "
          "to_char(l.starts_at AT TIME ZONE $2, 'Dy DD Mon, HH24:MI'), "
          "to_char(l.ends_at AT TIME ZONE $2, 'HH24:MI'), "
          "(l.lecturer_confirmed_at IS NOT NULL), "
          "GREATEST(1, ROUND(EXTRACT(EPOCH FROM (l.starts_at - now())) / 60))::int "
          "FROM lectures l "
          "JOIN courses c ON c.id = l.course_id "
          "JOIN users u ON u.id = l.lecturer_id "
          "JOIN class_groups g ON g.id = l.class_group_id "
          "JOIN venues v ON v.id = l.venue_id "
          "WHERE l.id = $1::int",
          {std::to_string(lid), s.timezone});
      if (info.rows() == 0) continue;

      std::string code = info.str(0, 0);
      std::string title = info.str(0, 1);
      int lecturer_id = info.integer(0, 2);
      std::string lecturer_name = info.str(0, 3);
      int group_id = info.integer(0, 4);
      std::string group_name = info.str(0, 5);
      std::string venue = info.str(0, 6);
      std::string when = info.str(0, 7) + "-" + info.str(0, 8);
      bool confirmed = info.boolean(0, 9);
      std::string mins = info.str(0, 10);

      notify_users(
          {lecturer_id},
          lid,
          confirmed ? "reminder" : "confirm_request",
          (confirmed ? "Reminder: " : "Please confirm: ") + code + " starts in " + mins + " min",
          when + " in " + venue + " with " + group_name + ". " +
              (confirmed ? "You have already confirmed."
                         : "Confirm availability or report if you are unable to attend."));

      auto students = class_student_ids(group_id);
      notify_users(
          students,
          lid,
          "reminder",
          "Reminder: " + code + " starts in " + mins + " min",
          code + " " + title + ", " + when + " in " + venue + " with " + lecturer_name + ". " +
              (confirmed ? "The lecturer has confirmed."
                         : "Awaiting the lecturer's confirmation. You'll be told as soon as they respond."));

      log_event(
          lid,
          0,
          "reminder",
          std::to_string(s.reminder_lead_minutes) + "-minute reminder sent to " + lecturer_name +
              " and " + std::to_string(students.size()) + " student(s) [C++17 scheduler].");
      res.reminders++;
    }

    // 2. Follow-up reminders for unanswered confirmations
    auto follow_ups = db_.exec_params(
        "UPDATE lectures SET follow_up_sent_at = now() "
        "WHERE status = 'awaiting' "
        "  AND reminder_sent_at IS NOT NULL "
        "  AND ends_at > now() "
        "  AND follow_up_sent_at IS NULL "
        "  AND reminder_sent_at <= now() - ($1::int * interval '1 minute') "
        "RETURNING id",
        {std::to_string(s.follow_up_after_minutes)});

    for (int i = 0; i < follow_ups.rows(); ++i) {
      int lid = follow_ups.integer(i, 0);
      auto info = db_.exec_params(
          "SELECT c.code, u.id, u.name, v.name, to_char(l.starts_at AT TIME ZONE $2, 'HH24:MI') "
          "FROM lectures l "
          "JOIN courses c ON c.id = l.course_id "
          "JOIN users u ON u.id = l.lecturer_id "
          "JOIN venues v ON v.id = l.venue_id "
          "WHERE l.id = $1::int",
          {std::to_string(lid), s.timezone});
      if (info.rows() == 0) continue;

      notify_users(
          {info.integer(0, 1)},
          lid,
          "confirm_request",
          "Second reminder: please confirm " + info.str(0, 0),
          "Students are waiting to hear whether " + info.str(0, 0) + " at " + info.str(0, 4) +
              " in " + info.str(0, 3) + " will take place.");
      log_event(lid, 0, "follow_up", "No response yet. Follow-up reminder sent to " + info.str(0, 2) + " [C++17 scheduler].");
      res.follow_ups++;
    }

    // 3. Escalations to authorized administrators (never auto-cancels)
    auto escalations = db_.exec_params(
        "UPDATE lectures SET escalated_at = now() "
        "WHERE status = 'awaiting' "
        "  AND reminder_sent_at IS NOT NULL "
        "  AND ends_at > now() "
        "  AND escalated_at IS NULL "
        "  AND reminder_sent_at <= now() - ($1::int * interval '1 minute') "
        "RETURNING id",
        {std::to_string(s.escalate_after_minutes)});

    for (int i = 0; i < escalations.rows(); ++i) {
      int lid = escalations.integer(i, 0);
      auto info = db_.exec_params(
          "SELECT c.code, c.title, u.name, l.class_group_id, g.name, v.name, "
          "to_char(l.starts_at AT TIME ZONE $2, 'HH24:MI') "
          "FROM lectures l "
          "JOIN courses c ON c.id = l.course_id "
          "JOIN users u ON u.id = l.lecturer_id "
          "JOIN class_groups g ON g.id = l.class_group_id "
          "JOIN venues v ON v.id = l.venue_id "
          "WHERE l.id = $1::int",
          {std::to_string(lid), s.timezone});
      if (info.rows() == 0) continue;

      notify_users(
          active_admin_ids(),
          lid,
          "escalation",
          "No response: " + info.str(0, 0) + " at " + info.str(0, 6),
          info.str(0, 2) + " has not responded to two reminders for " + info.str(0, 0) + " " +
              info.str(0, 1) + " (" + info.str(0, 5) + ", " + info.str(0, 4) +
              "). Status remains Awaiting Confirmation.");

      notify_users(
          class_student_ids(info.integer(0, 3)),
          lid,
          "escalation",
          "Still awaiting confirmation: " + info.str(0, 0),
          info.str(0, 2) + " hasn't responded yet and the timetable office has been alerted. "
                           "The lecture has not been cancelled.");

      log_event(lid, 0, "escalated", "Still no response. Escalated to the timetable office [C++17 scheduler].");
      res.escalations++;
    }

    db_.commit();
    return res;
  } catch (...) {
    db_.rollback();
    throw;
  }
}

int SmartLectureEngine::send_announcement(
    int author_id,
    const std::string& audience,
    const std::string& title,
    const std::string& body) {
  std::string where = "role IN ('student', 'lecturer') AND active = true";
  std::string label = "Everyone";
  if (audience == "students") {
    where = "role = 'student' AND active = true";
    label = "All students";
  } else if (audience == "lecturers") {
    where = "role = 'lecturer' AND active = true";
    label = "All lecturers";
  }

  auto r = db_.exec("SELECT id FROM users WHERE " + where);
  std::vector<int> ids;
  ids.reserve(r.rows());
  for (int i = 0; i < r.rows(); ++i) ids.push_back(r.integer(i, 0));
  if (ids.empty()) return 0;

  db_.begin();
  try {
    if (author_id > 0) {
      db_.exec_params(
          "INSERT INTO announcements (author_id, audience, title, body, recipient_count) "
          "VALUES ($1::int, $2, $3, $4, $5::int)",
          {std::to_string(author_id), label, title, body, std::to_string(ids.size())});
    } else {
      db_.exec_params(
          "INSERT INTO announcements (author_id, audience, title, body, recipient_count) "
          "VALUES (NULL, $1, $2, $3, $4::int)",
          {label, title, body, std::to_string(ids.size())});
    }
    notify_users(ids, 0, "announcement", title, body);
    db_.commit();
    return static_cast<int>(ids.size());
  } catch (...) {
    db_.rollback();
    throw;
  }
}

std::vector<AuditEvent> SmartLectureEngine::list_recent_events(int limit) {
  auto s = get_settings();
  auto r = db_.exec_params(
      "SELECT e.id, e.lecture_id, c.code, e.type, e.summary, "
      "to_char(e.created_at AT TIME ZONE $1, 'YYYY-MM-DD HH24:MI') "
      "FROM lecture_events e "
      "JOIN lectures l ON l.id = e.lecture_id "
      "JOIN courses c ON c.id = l.course_id "
      "ORDER BY e.id DESC LIMIT $2::int",
      {s.timezone, std::to_string(limit)});
  std::vector<AuditEvent> out;
  out.reserve(r.rows());
  for (int i = 0; i < r.rows(); ++i) {
    out.push_back({r.integer(i, 0), r.integer(i, 1), r.str(i, 2), r.str(i, 3), r.str(i, 4), r.str(i, 5)});
  }
  return out;
}

std::string SmartLectureEngine::export_lectures_csv() {
  auto rows = list_lectures(false);
  std::ostringstream ss;
  ss << "id,course_code,course_title,lecturer,class_group,venue,starts_at,ends_at,status,reason\r\n";
  for (const auto& l : rows) {
    ss << csv_cell(std::to_string(l.id)) << ","
       << csv_cell(l.course_code) << ","
       << csv_cell(l.course_title) << ","
       << csv_cell(l.lecturer_name) << ","
       << csv_cell(l.group_name) << ","
       << csv_cell(l.venue_name) << ","
       << csv_cell(l.starts_at) << ","
       << csv_cell(l.ends_at) << ","
       << csv_cell(l.status) << ","
       << csv_cell(l.status_reason) << "\r\n";
  }
  return ss.str();
}

void SmartLectureEngine::notify_users(
    const std::vector<int>& user_ids,
    int lecture_id,
    const std::string& kind,
    const std::string& title,
    const std::string& body) {
  std::vector<int> unique = user_ids;
  std::sort(unique.begin(), unique.end());
  unique.erase(std::unique(unique.begin(), unique.end()), unique.end());
  for (int uid : unique) {
    if (lecture_id > 0) {
      db_.exec_params(
          "INSERT INTO notifications (user_id, lecture_id, kind, title, body) "
          "VALUES ($1::int, $2::int, $3, $4, $5)",
          {std::to_string(uid), std::to_string(lecture_id), kind, title, body});
    } else {
      db_.exec_params(
          "INSERT INTO notifications (user_id, lecture_id, kind, title, body) "
          "VALUES ($1::int, NULL, $2, $3, $4)",
          {std::to_string(uid), kind, title, body});
    }
  }
}

void SmartLectureEngine::log_event(
    int lecture_id,
    int actor_id,
    const std::string& type,
    const std::string& summary) {
  if (actor_id > 0) {
    db_.exec_params(
        "INSERT INTO lecture_events (lecture_id, actor_id, type, summary) "
        "VALUES ($1::int, $2::int, $3, $4)",
        {std::to_string(lecture_id), std::to_string(actor_id), type, summary});
  } else {
    db_.exec_params(
        "INSERT INTO lecture_events (lecture_id, actor_id, type, summary) "
        "VALUES ($1::int, NULL, $2, $3)",
        {std::to_string(lecture_id), type, summary});
  }
}

std::vector<int> SmartLectureEngine::class_student_ids(int class_group_id) {
  auto r = db_.exec_params(
      "SELECT id FROM users WHERE role = 'student' AND active = true AND class_group_id = $1::int",
      {std::to_string(class_group_id)});
  std::vector<int> out;
  out.reserve(r.rows());
  for (int i = 0; i < r.rows(); ++i) out.push_back(r.integer(i, 0));
  return out;
}

std::vector<int> SmartLectureEngine::active_admin_ids() {
  auto r = db_.exec("SELECT id FROM users WHERE role = 'admin' AND active = true");
  std::vector<int> out;
  out.reserve(r.rows());
  for (int i = 0; i < r.rows(); ++i) out.push_back(r.integer(i, 0));
  return out;
}

}  // namespace smartlecture
