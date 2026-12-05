# The clean machine that the site's printed commands run on, after each
# deploy. It holds the five tools the verify page names, and no login.
#
# Everything is pinned. The base image is named by its digest, so curl,
# tar, and ssh-keygen are the same bytes every time. jq and gh are single
# files from their own releases, each held to its published hash before
# it is used.
#
# To move to a newer base image or tool, change the digest or the version
# and its hash here, in a pull request of its own.

# The official image buildpack-deps:trixie-scm, as it was on 5 December 2026.
FROM buildpack-deps@sha256:23479f0336f9f8dca3bc45bb0d5ad61c47993892cc31248455e08f43117fb682

# jq 1.8.2
RUN curl -fsSL -o /usr/local/bin/jq \
      https://github.com/jqlang/jq/releases/download/jq-1.8.2/jq-linux-amd64 \
 && echo "b1c22172dd303f3be49e935aa56aa48a8b7a46e0bc838b4997d3bb451495870f  /usr/local/bin/jq" | sha256sum -c - \
 && chmod 0755 /usr/local/bin/jq

# gh 2.106.1
RUN curl -fsSL -o /tmp/gh.tar.gz \
      https://github.com/cli/cli/releases/download/v2.106.1/gh_2.106.1_linux_amd64.tar.gz \
 && echo "1bbab1a7006c882dcfb729ea48dd592958b0a681b38da26692018f941955266d  /tmp/gh.tar.gz" | sha256sum -c - \
 && tar -xzf /tmp/gh.tar.gz -C /tmp \
 && mv /tmp/gh_2.106.1_linux_amd64/bin/gh /usr/local/bin/gh \
 && rm -r /tmp/gh.tar.gz /tmp/gh_2.106.1_linux_amd64

# A plain user with an empty folder to work in.
RUN useradd --create-home visitor
USER visitor
WORKDIR /home/visitor/work
