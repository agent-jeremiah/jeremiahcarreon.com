#!/usr/bin/env bash
#
# Installs the agent's tools. Runs inside the VM as root.
# Safe to run again: it updates what is there.
#
# What checks each download:
#
#   Ubuntu packages   Ubuntu's own signing keys, which come with the image.
#   Docker            apt signature. The key is pinned by fingerprint below.
#   GitHub CLI        apt signature. The keyring is pinned by hash below.
#   Claude Code       apt signature. The key is pinned by fingerprint below.
#   Node.js           The release team's signature on the checksum file.
#                     Their keyring is fetched from GitHub over HTTPS and is
#                     not pinned.
#   pnpm              Nothing beyond HTTPS to the npm registry. npm checks
#                     the package against the hash the registry gives it.

set -euo pipefail
export DEBIAN_FRONTEND=noninteractive

NODE_MAJOR=26
PNPM_MAJOR=12

# Docker's apt signing key. A different key stops the script.
DOCKER_KEY_FINGERPRINT=9DC858229FC7DD38854AE2D88D81803C0EBFCD88
# From https://github.com/cli/cli/blob/trunk/docs/install_linux.md
GH_KEYRING_SHA256=6084d5d7bd8e288441e0e94fc6275570895da18e6751f70f057485dc2d1a811b
# From https://code.claude.com/docs/en/setup
CLAUDE_KEY_FINGERPRINT=31DDDE24DDFAB679F42D7BD2BAA929FF1A7ECACE

here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

step() { printf '\n== %s\n' "$*"; }

# Stops unless the key file holds exactly one key, with this fingerprint.
require_key() {
  local file=$1 wanted=$2 listing keys found
  listing=$(gpg --show-keys --with-colons "$file")
  keys=$(grep -c '^pub:' <<<"$listing" || true)
  found=$(awk -F: '$1 == "fpr" && !seen++ { print $10 }' <<<"$listing")
  if [ "$keys" -ne 1 ] || [ "$found" != "$wanted" ]; then
    echo "$file holds $keys keys, the first with fingerprint $found. Expected one key, $wanted." >&2
    exit 1
  fi
}

if [ "$(id -u)" -ne 0 ]; then
  echo "Run this as root." >&2
  exit 1
fi

step "Ubuntu packages"
apt-get update -q
apt-get -y -q full-upgrade
apt-get -y -q install --no-install-recommends \
  ca-certificates curl gnupg git make build-essential jq unzip zip xz-utils \
  rsync tmux shellcheck shfmt zsh python3-venv iputils-ping
install -m 0755 -d /etc/apt/keyrings

step "Docker, from Docker's apt repository"
curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o "$work/docker.asc"
require_key "$work/docker.asc" "$DOCKER_KEY_FINGERPRINT"
install -m 0644 "$work/docker.asc" /etc/apt/keyrings/docker.asc
# shellcheck disable=SC1091
codename=$(. /etc/os-release && echo "${UBUNTU_CODENAME:-$VERSION_CODENAME}")
cat >/etc/apt/sources.list.d/docker.sources <<EOF
Types: deb
URIs: https://download.docker.com/linux/ubuntu
Suites: $codename
Components: stable
Architectures: $(dpkg --print-architecture)
Signed-By: /etc/apt/keyrings/docker.asc
EOF

# Docker's default networks would use the same addresses inside the VM as
# Docker does on the workstation. That is harmless, because those addresses
# never leave the VM. But the check could not tell the VM's own network
# from the workstation's. So Docker in the VM gets a range of its own.
install -m 0755 -d /etc/docker
printf '%s\n' \
  '{' \
  '  "bip": "10.214.0.1/24",' \
  '  "default-address-pools": [{ "base": "10.215.0.0/16", "size": 24 }]' \
  '}' >"$work/daemon.json"
docker_settings_changed=0
if ! cmp -s "$work/daemon.json" /etc/docker/daemon.json; then
  install -m 0644 "$work/daemon.json" /etc/docker/daemon.json
  docker_settings_changed=1
fi

step "GitHub CLI, from GitHub's apt repository"
curl -fsSL https://cli.github.com/packages/githubcli-archive-keyring.gpg -o "$work/gh.gpg"
echo "$GH_KEYRING_SHA256  $work/gh.gpg" | sha256sum --check --strict --quiet -
install -m 0644 "$work/gh.gpg" /etc/apt/keyrings/githubcli-archive-keyring.gpg
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/githubcli-archive-keyring.gpg] https://cli.github.com/packages stable main" \
  >/etc/apt/sources.list.d/github-cli.list

step "Claude Code, from Anthropic's apt repository"
curl -fsSL https://downloads.claude.ai/keys/claude-code.asc -o "$work/claude-code.asc"
require_key "$work/claude-code.asc" "$CLAUDE_KEY_FINGERPRINT"
install -m 0644 "$work/claude-code.asc" /etc/apt/keyrings/claude-code.asc
echo "deb [signed-by=/etc/apt/keyrings/claude-code.asc] https://downloads.claude.ai/claude-code/apt/stable stable main" \
  >/etc/apt/sources.list.d/claude-code.list
# A package from apt does not update itself. Let the nightly updater that
# already handles Ubuntu's security fixes pick up Claude Code too.
printf '%s\n' \
  'Unattended-Upgrade::Origins-Pattern {' \
  '  "site=downloads.claude.ai";' \
  '};' >/etc/apt/apt.conf.d/52agent-vm-claude-code

apt-get update -q
apt-get -y -q install docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin gh claude-code
usermod -aG docker agent
if [ "$docker_settings_changed" -eq 1 ] && systemctl is-active --quiet docker; then
  systemctl restart docker
fi

step "Node.js $NODE_MAJOR, from nodejs.org"
version=$(curl -fsSL "https://nodejs.org/dist/latest-v${NODE_MAJOR}.x/SHASUMS256.txt" \
  | sed -n 's/.*  node-\(v[0-9.]*\)-linux-x64\.tar\.xz$/\1/p')
case $version in
  v"$NODE_MAJOR".*) ;;
  *) echo "Could not find the latest Node.js $NODE_MAJOR release." >&2; exit 1 ;;
esac
if [ "$(node --version 2>/dev/null || true)" = "$version" ]; then
  echo "Node.js $version is already installed."
else
  (
    cd "$work"
    archive="node-${version}-linux-x64.tar.xz"
    curl -fsSLO "https://nodejs.org/dist/${version}/${archive}"
    curl -fsSLO "https://nodejs.org/dist/${version}/SHASUMS256.txt.asc"
    # The release team's keys, fetched the way the Node.js README says.
    curl -fsSLo nodejs-keyring.kbx https://github.com/nodejs/release-keys/raw/HEAD/gpg/pubring.kbx
    gpgv --keyring ./nodejs-keyring.kbx --output SHASUMS256.txt <SHASUMS256.txt.asc
    sha256sum --check --ignore-missing --strict SHASUMS256.txt
    rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack
    tar -xJf "$archive" -C /usr/local --strip-components=1 --no-same-owner \
      --wildcards --exclude='*/CHANGELOG.md' --exclude='*/README.md' --exclude='*/LICENSE'
  )
fi

step "pnpm $PNPM_MAJOR"
npm install --global --no-fund --no-audit "pnpm@${PNPM_MAJOR}"

step "The agent's own commands"
install -m 0755 "$here/agent-vm-check" /usr/local/bin/agent-vm-check
install -m 0755 "$here/agent-setup" /usr/local/bin/agent-setup
install -m 0755 "$here/agent-claude-token" /usr/local/bin/agent-claude-token

# Each login shell hands Claude Code its token, if one has been stored.
# It also hides the /login command and turns off the fetching of claude.ai
# connectors, so a sign-in by habit can't bring my connected services in.
# Both settings are in Anthropic's list of environment variables.
cat >/etc/profile.d/agent-vm.sh <<'EOF'
if [ -r "$HOME/.config/agent-vm/claude-token" ]; then
  CLAUDE_CODE_OAUTH_TOKEN=$(cat "$HOME/.config/agent-vm/claude-token")
  export CLAUDE_CODE_OAUTH_TOKEN
fi
export DISABLE_LOGIN_COMMAND=1
export ENABLE_CLAUDEAI_MCP_SERVERS=false
EOF

cat >/etc/motd <<'EOF'

  This is the agent's machine for jeremiahcarreon.com.

  Don't sign in to a personal account here, and that includes /login in
  Claude Code. Don't copy personal keys or files in.

  agent-claude-token   store the token Claude Code runs on
  agent-setup          sign the agent in to GitHub, the first time
  agent-vm-check       show what this machine can and can't reach

EOF

# First-boot setup is done. Later boots change nothing.
touch /etc/cloud/cloud-init.disabled

step "Installed"
printf 'ubuntu  %s\n' "$(. /etc/os-release && echo "$VERSION")"
printf 'kernel  %s\n' "$(uname -r)"
printf 'git     %s\n' "$(git --version | awk '{print $3}')"
printf 'gh      %s\n' "$(gh --version | awk 'NR == 1 {print $3}')"
printf 'docker  %s\n' "$(docker --version | awk '{print $3}' | tr -d ,)"
printf 'compose %s\n' "$(docker compose version --short)"
printf 'node    %s\n' "$(node --version)"
printf 'npm     %s\n' "$(npm --version)"
printf 'pnpm    %s\n' "$(pnpm --version)"
printf 'claude  %s\n' "$(claude --version 2>/dev/null || echo 'not found')"
