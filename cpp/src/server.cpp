#include "smartlecture.hpp"

#include <atomic>
#include <chrono>
#include <cstdint>
#include <cstring>
#include <iostream>
#include <sstream>
#include <thread>

#if defined(_WIN32)
  #include <winsock2.h>
  #include <ws2tcpip.h>
  using SocketHandle = SOCKET;
  constexpr SocketHandle INVALID_SOCK = INVALID_SOCKET;
  inline void close_socket(SocketHandle s) { closesocket(s); }
#else
  #include <arpa/inet.h>
  #include <netinet/in.h>
  #include <sys/socket.h>
  #include <unistd.h>
  using SocketHandle = int;
  constexpr SocketHandle INVALID_SOCK = -1;
  inline void close_socket(SocketHandle s) { close(s); }
#endif

namespace smartlecture {

namespace {

std::string http_response(int status, const std::string& status_text, const std::string& body, const std::string& content_type = "application/json") {
  std::ostringstream ss;
  ss << "HTTP/1.1 " << status << " " << status_text << "\r\n"
     << "Content-Type: " << content_type << "; charset=utf-8\r\n"
     << "Content-Length: " << body.size() << "\r\n"
     << "Cache-Control: no-store\r\n"
     << "Connection: close\r\n\r\n"
     << body;
  return ss.str();
}

std::string handle_request(const std::string& method, const std::string& path, SmartLectureEngine& engine, PgClient& db) {
  if (method == "GET" && path == "/api/cpp/health") {
    bool ok = db.ping();
    return http_response(ok ? 200 : 500, ok ? "OK" : "Internal Server Error", ok ? "{\"ok\":true,\"engine\":\"cpp17\"}" : "{\"ok\":false}");
  }

  if (method == "GET" && path == "/api/cpp/summary") {
    auto s = engine.get_settings();
    auto r = engine.get_summary();
    std::ostringstream js;
    js << "{\"institution\":\"" << json_escape(s.institution_name)
       << "\",\"department\":\"" << json_escape(s.department_name)
       << "\",\"timezone\":\"" << json_escape(s.timezone)
       << "\",\"courses\":" << r.courses
       << ",\"venues\":" << r.venues
       << ",\"classGroups\":" << r.class_groups
       << ",\"students\":" << r.students
       << ",\"lecturers\":" << r.lecturers
       << ",\"admins\":" << r.admins
       << ",\"lectures\":" << r.total_lectures
       << ",\"confirmed\":" << r.confirmed
       << ",\"awaiting\":" << r.awaiting
       << ",\"cancelled\":" << r.cancelled
       << ",\"rescheduled\":" << r.rescheduled
       << ",\"venueChanged\":" << r.venue_changed
       << ",\"notificationsSent\":" << r.notifications_sent << "}";
    return http_response(200, "OK", js.str());
  }

  if (method == "GET" && path == "/api/cpp/lectures") {
    auto rows = engine.list_lectures(true);
    std::ostringstream js;
    js << "{\"lectures\":[";
    for (size_t i = 0; i < rows.size(); ++i) {
      if (i > 0) js << ",";
      const auto& l = rows[i];
      js << "{\"id\":" << l.id
         << ",\"courseCode\":\"" << json_escape(l.course_code)
         << "\",\"courseTitle\":\"" << json_escape(l.course_title)
         << "\",\"lecturer\":\"" << json_escape(l.lecturer_name)
         << "\",\"classGroup\":\"" << json_escape(l.group_name)
         << "\",\"venue\":\"" << json_escape(l.venue_name)
         << "\",\"startsAt\":\"" << json_escape(l.starts_at)
         << "\",\"endsAt\":\"" << json_escape(l.ends_at)
         << "\",\"status\":\"" << json_escape(l.status) << "\"}";
    }
    js << "]}";
    return http_response(200, "OK", js.str());
  }

  if (method == "POST" && path == "/api/cpp/scheduler/tick") {
    auto res = engine.run_scheduler_tick();
    std::ostringstream js;
    js << "{\"ok\":true,\"engine\":\"cpp17\",\"reminders\":" << res.reminders
       << ",\"followUps\":" << res.follow_ups
       << ",\"escalations\":" << res.escalations << "}";
    return http_response(200, "OK", js.str());
  }

  return http_response(404, "Not Found", "{\"error\":\"Endpoint not found\"}");
}

}  // namespace

int run_http_server(const std::string& conninfo, int port) {
#if defined(_WIN32)
  WSADATA wsa;
  if (WSAStartup(MAKEWORD(2, 2), &wsa) != 0) {
    std::cerr << "WSAStartup failed.\n";
    return 1;
  }
#endif

  PgClient db(conninfo);
  SmartLectureEngine engine(db);

  SocketHandle server_fd = socket(AF_INET, SOCK_STREAM, 0);
  if (server_fd == INVALID_SOCK) {
    std::cerr << "Could not create socket.\n";
    return 1;
  }

  int opt = 1;
#if defined(_WIN32)
  setsockopt(server_fd, SOL_SOCKET, SO_REUSEADDR, reinterpret_cast<const char*>(&opt), sizeof(opt));
#else
  setsockopt(server_fd, SOL_SOCKET, SO_REUSEADDR, &opt, sizeof(opt));
#endif

  sockaddr_in addr{};
  addr.sin_family = AF_INET;
  addr.sin_addr.s_addr = htonl(INADDR_LOOPBACK);
  addr.sin_port = htons(static_cast<uint16_t>(port));

  if (bind(server_fd, reinterpret_cast<sockaddr*>(&addr), sizeof(addr)) < 0) {
    std::cerr << "Could not bind port " << port << ".\n";
    close_socket(server_fd);
    return 1;
  }
  if (listen(server_fd, 16) < 0) {
    std::cerr << "listen() failed.\n";
    close_socket(server_fd);
    return 1;
  }

  std::atomic<bool> running{true};
  std::thread scheduler_thread([&]() {
    while (running.load()) {
      try {
        PgClient bg_db(conninfo);
        SmartLectureEngine bg_engine(bg_db);
        auto res = bg_engine.run_scheduler_tick();
        if (res.reminders || res.follow_ups || res.escalations) {
          std::cout << "[cpp-scheduler] reminders=" << res.reminders
                    << " followUps=" << res.follow_ups
                    << " escalations=" << res.escalations << "\n"
                    << std::flush;
        }
      } catch (const std::exception& ex) {
        std::cerr << "[cpp-scheduler] error: " << ex.what() << "\n";
      }
      for (int i = 0; i < 30 && running.load(); ++i) {
        std::this_thread::sleep_for(std::chrono::seconds(1));
      }
    }
  });

  std::cout << "SmartLecture C++17 server listening on http://127.0.0.1:" << port << "\n"
            << "Endpoints:\n"
            << "  GET  /api/cpp/health\n"
            << "  GET  /api/cpp/summary\n"
            << "  GET  /api/cpp/lectures\n"
            << "  POST /api/cpp/scheduler/tick\n"
            << "Background 30-second reminder scheduler active.\n"
            << std::flush;

  while (running.load()) {
    SocketHandle client_fd = accept(server_fd, nullptr, nullptr);
    if (client_fd == INVALID_SOCK) continue;

    char buf[4096];
    int n = static_cast<int>(recv(client_fd, buf, sizeof(buf) - 1, 0));
    if (n > 0) {
      buf[n] = '\0';
      std::istringstream req(buf);
      std::string method, path;
      req >> method >> path;
      auto qpos = path.find('?');
      if (qpos != std::string::npos) path = path.substr(0, qpos);

      std::string resp;
      try {
        resp = handle_request(method, path, engine, db);
      } catch (const std::exception& ex) {
        resp = http_response(500, "Internal Server Error", "{\"error\":\"" + json_escape(ex.what()) + "\"}");
      }
      send(client_fd, resp.c_str(), static_cast<int>(resp.size()), 0);
    }
    close_socket(client_fd);
  }

  running.store(false);
  if (scheduler_thread.joinable()) scheduler_thread.join();
  close_socket(server_fd);
#if defined(_WIN32)
  WSACleanup();
#endif
  return 0;
}

}  // namespace smartlecture
