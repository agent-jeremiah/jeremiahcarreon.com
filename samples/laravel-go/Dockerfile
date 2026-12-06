# The sample runs in Docker only. The image is pinned by tag and digest.
# A tag can be moved. A digest can't.
FROM golang:1.27.4-alpine3.24@sha256:70bd7ddea8b6cbe5d6943cde279d6b67feb10cc924fb9100d1d8757c1575b280

# Use the Go in this image, and the module versions go.sum pins. No step
# after the build needs the network.
ENV GOTOOLCHAIN=local GOFLAGS=-mod=readonly CGO_ENABLED=0
WORKDIR /src

COPY go.mod go.sum ./
RUN go mod download

COPY . .
# Build the program, and build the tests once without running them, so
# "go test ./..." starts fast with no network.
RUN go build -o app . && go test -count=1 -run '^$' ./... > /dev/null
