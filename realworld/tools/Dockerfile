FROM golang:1.27-alpine AS build
WORKDIR /src
COPY tools/go.mod tools/go.sum ./
COPY loadgen/ ./loadgen/
COPY slow/main.go ./slow/main.go
RUN CGO_ENABLED=0 GOOS=linux GOARCH=arm64 go build -o /out/loadgen ./loadgen \
    && CGO_ENABLED=0 GOOS=linux GOARCH=arm64 go build -o /out/slowsvc ./slow

FROM alpine:3.20
COPY --from=build /out/loadgen /usr/local/bin/loadgen
COPY --from=build /out/slowsvc /usr/local/bin/slowsvc
RUN chmod +x /usr/local/bin/loadgen /usr/local/bin/slowsvc
CMD ["sleep", "infinity"]
