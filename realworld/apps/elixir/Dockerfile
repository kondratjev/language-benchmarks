FROM elixir:1.19-alpine AS build
WORKDIR /src
RUN apk add --no-cache build-base
ENV MIX_ENV=prod
RUN mix local.hex --force && mix local.rebar --force
COPY mix.exs mix.lock ./
RUN mix deps.get --only prod
COPY lib ./lib
RUN mix deps.compile && mix compile --force

FROM elixir:1.19-alpine
WORKDIR /app
COPY --from=build /src/_build/prod/lib /app/lib
ENV ERL_LIBS="/app/lib"
ENV ERL_FLAGS="+S 2:2 +SDcpu 8 +SDio 8"
EXPOSE 8000 8001
CMD ["elixir", "-e", "Bench.main()"]
