# 13. The built site is packed by our code, so the same files give the same bytes

Status: accepted with pull request 22.

## Context

The deploy will attest one archive of the built site and publish its hash. That hash should name exactly one set of files. The system's `tar` can do it with several options, but they differ between versions and between Linux and macOS.

## Decision

- `tools/package.ts` writes the archive format itself, in about 30 lines.
- Files go in by path, in byte order. Every entry has the same mode, owner 0, and time 0.
- The archive holds a list named `SHA256SUMS`, with the hash of every file, in the form `sha256sum` reads.

## What follows

- The archive names no user, no machine, and no time.
- Anyone can unpack it with their own `tar` and check it with their own `sha256sum`. The tests do exactly that.
- It refuses a link, an odd file name, an empty folder, and a path over 100 characters. A link could pull a private file into a public archive.
- Two builds of one commit still give two archives, because the receipt shows the build time. The build check does not promise a rebuild that matches bit for bit.
