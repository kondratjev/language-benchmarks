FROM ubuntu:26.04 AS build
ARG DROGON_VERSION=v1.9.14
ARG GRPC_VERSION=v1.86.1
RUN apt-get update \
    && apt-get install -y --no-install-recommends \
        build-essential pkg-config ca-certificates cmake ninja-build git curl \
        libpq-dev libhiredis-dev libssl-dev libargon2-dev \
        libcrypt-dev libjsoncpp-dev nlohmann-json3-dev rapidjson-dev libsimdjson-dev \
        uuid-dev zlib1g-dev libbrotli-dev \
    && rm -rf /var/lib/apt/lists/*
# Drogon v1.9.14 from source (shared libs -> /usr/local)
RUN git clone --depth 1 --branch ${DROGON_VERSION} --recurse-submodules --shallow-submodules \
        https://github.com/drogonframework/drogon.git /tmp/drogon \
    && cmake -S /tmp/drogon -B /tmp/drogon/build -GNinja \
        -DCMAKE_BUILD_TYPE=Release \
        -DBUILD_EXAMPLES=OFF -DBUILD_CTL=OFF -DBUILD_SHARED_LIBS=ON \
        -DBUILD_MYSQL=OFF -DBUILD_SQLITE=OFF -DBUILD_YAML_CONFIG=OFF \
    && cmake --build /tmp/drogon/build -j"$(nproc)" \
    && cmake --install /tmp/drogon/build \
    && ldconfig \
    && rm -rf /tmp/drogon
# gRPC (latest stable) from source (shared libs -> /usr/local);
# system OpenSSL/zlib, bundled protobuf/abseil/re2/c-ares submodules.
RUN git clone --depth 1 --branch ${GRPC_VERSION} https://github.com/grpc/grpc.git /tmp/grpc \
    && git -C /tmp/grpc submodule update --init --depth 1 --recursive \
        third_party/abseil-cpp third_party/protobuf third_party/re2 third_party/cares/cares third_party/grpc-proto \
    && cmake -S /tmp/grpc -B /tmp/grpc/build -GNinja \
        -DCMAKE_BUILD_TYPE=Release \
        -DBUILD_SHARED_LIBS=ON \
        -DgRPC_BUILD_TESTS=OFF \
        -DgRPC_BUILD_GRPC_CSHARP_PLUGIN=OFF \
        -DgRPC_BUILD_GRPC_NODE_PLUGIN=OFF \
        -DgRPC_BUILD_GRPC_OBJECTIVE_C_PLUGIN=OFF \
        -DgRPC_BUILD_GRPC_PHP_PLUGIN=OFF \
        -DgRPC_BUILD_GRPC_PYTHON_PLUGIN=OFF \
        -DgRPC_BUILD_GRPC_RUBY_PLUGIN=OFF \
        -DgRPC_SSL_PROVIDER=package \
        -DgRPC_ZLIB_PROVIDER=package \
        -DgRPC_PROTOBUF_PROVIDER=module \
        -DgRPC_ABSL_PROVIDER=module \
        -DgRPC_RE2_PROVIDER=module \
        -DgRPC_CARES_PROVIDER=module \
        -Dprotobuf_BUILD_TESTS=OFF \
    && cmake --build /tmp/grpc/build -j"$(nproc)" \
    && cmake --install /tmp/grpc/build \
    && ldconfig \
    && rm -rf /tmp/grpc
RUN apt-get update \
    && apt-get install -y --no-install-recommends libjwt-dev \
    && rm -rf /var/lib/apt/lists/*
# libgraphqlparser (graphql/libgraphqlparser, formerly facebookincubator/graphql)
# from source, static -> /usr/local. Upstream v0.7.0 is archived and its build
# requires Python 2 (gone from ubuntu:26.04): patch CMake to Python 3 and run
# the ast/ generators through fissix (lib2to3 port), build shared->static, and
# let CMake's policy floor pass on modern CMake. No bison/flex installed, so
# the checked-in parsergen/ sources are used.
ARG GRAPHQLPARSER_VERSION=v0.7.0
RUN apt-get update \
    && apt-get install -y --no-install-recommends python3 python3-fissix \
    && rm -rf /var/lib/apt/lists/* \
    && git clone --depth 1 --branch ${GRAPHQLPARSER_VERSION} \
        https://github.com/graphql/libgraphqlparser.git /tmp/graphqlparser \
    && sed -i "s/FIND_PACKAGE(PythonInterp 2 REQUIRED)/FIND_PACKAGE(PythonInterp 3 REQUIRED)/" /tmp/graphqlparser/CMakeLists.txt \
    && sed -i "/NOT PYTHON_VERSION_MAJOR EQUAL 2/,+2d" /tmp/graphqlparser/CMakeLists.txt \
    && sed -i "s/ADD_LIBRARY(graphqlparser SHARED/ADD_LIBRARY(graphqlparser STATIC/" /tmp/graphqlparser/CMakeLists.txt \
    && sed -i "s/INSTALL(TARGETS graphqlparser$/INSTALL(TARGETS graphqlparser ARCHIVE DESTINATION lib/" /tmp/graphqlparser/CMakeLists.txt \
    && python3 -m fissix --write --nobackups /tmp/graphqlparser/ast \
    && cmake -S /tmp/graphqlparser -B /tmp/graphqlparser/build -GNinja \
        -DCMAKE_BUILD_TYPE=Release \
        -DCMAKE_POLICY_VERSION_MINIMUM=3.5 \
        -DCMAKE_INSTALL_PREFIX=/usr/local \
    && cmake --build /tmp/graphqlparser/build -j"$(nproc)" \
    && cmake --install /tmp/graphqlparser/build \
    && rm -rf /tmp/graphqlparser
WORKDIR /src
COPY app.h main.cpp db.cpp cache.cpp auth.cpp media.cpp compute.cpp kdf.cpp qr.cpp graphql.cpp csv.cpp events.proto ./
RUN g++ --version \
    && /usr/local/bin/protoc -I. --cpp_out=. --grpc_out=. --plugin=protoc-gen-grpc=/usr/local/bin/grpc_cpp_plugin events.proto \
    && mkdir -p /out/libs && g++ -std=c++20 -O3 -march=native -DNDEBUG -flto \
    $(pkg-config --cflags libpq jsoncpp) \
    main.cpp db.cpp cache.cpp auth.cpp media.cpp compute.cpp kdf.cpp qr.cpp graphql.cpp csv.cpp events.pb.cc events.grpc.pb.cc \
    -o /out/server \
    $(pkg-config --libs jsoncpp) \
    -L/usr/local/lib \
    -lgraphqlparser \
    -ldrogon -ltrantor -ljsoncpp -lpq -lhiredis -lssl -lcrypto \
    -largon2 -lcrypt -lz -luuid -lsimdjson -ljwt -lgrpc++ -lgrpc -lgpr -lprotobuf \
    $(for f in /usr/local/lib/libabsl_*.so; do printf -- "-l%s " "$(basename "$f" .so | sed 's/^lib//')"; done) \
    -lre2 -pthread \
    && for f in $(ldd /out/server | awk '$3 ~ /^\// {print $3}'); do \
         case "$f" in /usr/local/lib/*) cp -L "$f" /out/libs/ ;; esac; \
       done \
    && ls -la /out/libs/

FROM ubuntu:26.04
RUN apt-get update \
    && apt-get install -y --no-install-recommends \
        ca-certificates libpq5 libhiredis1.1.0 \
        libssl3t64 libargon2-1 libcrypt1 libjsoncpp26 \
        libbrotli1 zlib1g libuuid1 libsimdjson29 libjwt2 \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=build /out/server /server
COPY --from=build /out/libs/ /usr/local/lib/
RUN ldconfig
EXPOSE 8000 8001 8002
CMD ["/server"]
