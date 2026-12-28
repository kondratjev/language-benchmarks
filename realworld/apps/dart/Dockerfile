FROM dart:3.14.5 AS build
WORKDIR /app
COPY pubspec.yaml pubspec.lock* ./
RUN dart pub get --offline || dart pub get
COPY bin/ ./bin/
COPY lib/ ./lib/
COPY events.proto ./
RUN dart compile exe bin/server.dart -o server

FROM dart:3.14.5
WORKDIR /app
COPY --from=build /app/server /app/server
COPY events.proto ./
EXPOSE 8000 8001
CMD ["/app/server"]
