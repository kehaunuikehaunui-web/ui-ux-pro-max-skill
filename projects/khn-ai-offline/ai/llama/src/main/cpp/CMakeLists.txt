# KHN AI OFFLINE - native inference library (Android).
cmake_minimum_required(VERSION 3.22.1)
project(khn_llama LANGUAGES C CXX)

set(CMAKE_C_STANDARD 11)
set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

set(KHN_LLAMA_DIR "${CMAKE_CURRENT_LIST_DIR}/../../../../../third_party/llama.cpp" CACHE PATH "llama.cpp source")
if(NOT EXISTS "${KHN_LLAMA_DIR}/CMakeLists.txt")
    message(FATAL_ERROR "llama.cpp not found in ${KHN_LLAMA_DIR}: run scripts/fetch-llama-cpp.sh")
endif()

# llama.cpp build options: library + common utils only, CPU backend, no network code.
set(LLAMA_BUILD_COMMON   ON  CACHE BOOL "" FORCE)
set(LLAMA_BUILD_TESTS    OFF CACHE BOOL "" FORCE)
set(LLAMA_BUILD_TOOLS    OFF CACHE BOOL "" FORCE)
set(LLAMA_BUILD_EXAMPLES OFF CACHE BOOL "" FORCE)
set(LLAMA_BUILD_SERVER   OFF CACHE BOOL "" FORCE)
set(LLAMA_BUILD_APP      OFF CACHE BOOL "" FORCE)
set(LLAMA_OPENSSL        OFF CACHE BOOL "" FORCE)
set(LLAMA_SUBPROCESS     OFF CACHE BOOL "" FORCE)
set(GGML_NATIVE          OFF CACHE BOOL "" FORCE)
set(GGML_OPENMP          OFF CACHE BOOL "" FORCE) # ggml thread pool: no libomp runtime dependency
set(GGML_LLAMAFILE       OFF CACHE BOOL "" FORCE)
set(GGML_CPU_KLEIDIAI    OFF CACHE BOOL "" FORCE) # would download sources at configure time

if(ANDROID_ABI STREQUAL "arm64-v8a")
    # One CPU backend per ARM feature level (v8.0 ... v9.2); the best one is picked at runtime,
    # so low-end (Cortex-A53) and recent (i8mm, SVE2) phones both get a working, fast build.
    set(BUILD_SHARED_LIBS     ON CACHE BOOL "" FORCE)
    set(GGML_BACKEND_DL       ON CACHE BOOL "" FORCE)
    set(GGML_CPU_ALL_VARIANTS ON CACHE BOOL "" FORCE)
else()
    # x86_64 (emulators): single generic CPU backend.
    set(BUILD_SHARED_LIBS     ON  CACHE BOOL "" FORCE)
    set(GGML_BACKEND_DL       OFF CACHE BOOL "" FORCE)
    set(GGML_CPU_ALL_VARIANTS OFF CACHE BOOL "" FORCE)
endif()

add_subdirectory(${KHN_LLAMA_DIR} llama-build)

add_library(khn_llama SHARED khn_engine.cpp khn_jni.cpp)
target_link_libraries(khn_llama PRIVATE llama llama-common android log)
target_compile_options(khn_llama PRIVATE -Wall -Wextra -fexceptions -frtti)
# 16 KB page size compatibility (Android 15+ devices).
target_link_options(khn_llama PRIVATE "-Wl,-z,max-page-size=16384")
