FROM golang:1.27-alpine AS build
WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download
COPY *.go ./
COPY events/ ./events/
RUN CGO_ENABLED=0 GOOS=linux GOARCH=arm64 go build -o /server .

FROM alpine:3.20
COPY --from=build /server /server
CMD ["/server"]
