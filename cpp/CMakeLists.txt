cmake_minimum_required(VERSION 3.16)
project(smartlecture_cpp LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

add_executable(smartlecture_cpp
  src/main.cpp
  src/smartlecture.cpp
  src/server.cpp
)

target_include_directories(smartlecture_cpp PRIVATE include)

if(WIN32)
  target_link_libraries(smartlecture_cpp PRIVATE ws2_32)
else()
  find_package(Threads REQUIRED)
  target_link_libraries(smartlecture_cpp PRIVATE ${CMAKE_DL_LIBS} Threads::Threads)
endif()
