FROM ruby:3.4-slim AS build
RUN apt-get update && apt-get install -y --no-install-recommends \
        build-essential libpq-dev pkg-config \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY Gemfile Gemfile.lock* ./
RUN bundle install --jobs=4
COPY lib/ ./lib/
COPY config.ru puma.rb events.proto ./

FROM ruby:3.4-slim
RUN apt-get update && apt-get install -y --no-install-recommends libpq5 \
    && rm -rf /var/lib/apt/lists/*
ENV RUBY_YJIT_ENABLE=1
WORKDIR /app
COPY --from=build /usr/local/bundle /usr/local/bundle
COPY --from=build /app ./
COPY Gemfile Gemfile.lock* ./
EXPOSE 8000 8001
CMD ["sh", "-c", "bundle exec ruby lib/grpc_server.rb & exec bundle exec puma -C puma.rb config.ru"]
