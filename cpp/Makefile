CXX ?= g++
CXXFLAGS ?= -std=c++17 -O2 -Wall -Wextra -Iinclude

TARGET := smartlecture_cpp
SRCS := src/main.cpp src/smartlecture.cpp src/server.cpp

ifeq ($(OS),Windows_NT)
  TARGET := smartlecture_cpp.exe
  LDFLAGS += -lws2_32
else
  LDFLAGS += -ldl -pthread
endif

all: $(TARGET)

$(TARGET): $(SRCS) include/pg_client.hpp include/smartlecture.hpp
	$(CXX) $(CXXFLAGS) $(SRCS) -o $(TARGET) $(LDFLAGS)

clean:
	rm -f smartlecture_cpp smartlecture_cpp.exe

.PHONY: all clean
