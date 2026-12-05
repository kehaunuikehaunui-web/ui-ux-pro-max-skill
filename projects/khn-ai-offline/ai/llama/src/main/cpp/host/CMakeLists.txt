# Host build of the KHN native engine + test driver (development machine only).
#   cmake -S ai/llama/src/main/cpp/host -B build/host -G Ninja -DCMAKE_BUILD_TYPE=Release
#   ninja -C build/host && build/host/khn_engine_host_test model.gguf
cmake_minimum_required(VERSION 3.22)
project(khn_engine_host LANGUAGES C CXX)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

set(KHN_LLAMA_DIR "${CMAKE_CURRENT_LIST_DIR}/../../../../../../third_party/llama.cpp" CACHE PATH "llama.cpp source")
if(NOT EXISTS "${KHN_LLAMA_DIR}/CMakeLists.txt")
    message(FATAL_ERROR "llama.cpp not found in ${KHN_LLAMA_DIR}: run scripts/fetch-llama-cpp.sh")
endif()

set(LLAMA_BUILD_COMMON ON CACHE BOOL "" FORCE)
set(LLAMA_BUILD_TESTS OFF CACHE BOOL "" FORCE)
set(LLAMA_BUILD_TOOLS OFF CACHE BOOL "" FORCE)
set(LLAMA_BUILD_EXAMPLES OFF CACHE BOOL "" FORCE)
set(LLAMA_BUILD_SERVER OFF CACHE BOOL "" FORCE)
set(LLAMA_BUILD_APP OFF CACHE BOOL "" FORCE)
set(LLAMA_OPENSSL OFF CACHE BOOL "" FORCE)
set(LLAMA_SUBPROCESS OFF CACHE BOOL "" FORCE)
set(GGML_NATIVE ON CACHE BOOL "" FORCE)

add_subdirectory(${KHN_LLAMA_DIR} llama-build)

add_executable(khn_engine_host_test ../khn_engine.cpp engine_host_test.cpp)
find_package(Threads REQUIRED)
target_link_libraries(khn_engine_host_test PRIVATE llama llama-common Threads::Threads)

# JNI bridge for JVM integration tests (ai/llama unit tests load it through java.library.path).
find_package(JNI)
if(JNI_FOUND)
    add_library(khn_llama SHARED ../khn_engine.cpp ../khn_jni.cpp)
    target_include_directories(khn_llama PRIVATE ${JNI_INCLUDE_DIRS})
    target_link_libraries(khn_llama PRIVATE llama llama-common Threads::Threads)
endif()
