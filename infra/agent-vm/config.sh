# Shared settings for the agent VM scripts. This file is sourced, not run.
# shellcheck shell=bash
# shellcheck disable=SC2034 # The scripts that source this file use these.

VM_NAME=agent-vm
VM_NETWORK=agent-vm
VM_IP=10.213.77.2
VM_GATEWAY=10.213.77.1
VM_TAP=agentvm0
VM_CID=4213
VM_POOL=default
VM_DISK_GIB=60
UBUNTU_SERIES=noble

# Parts first, the main filter last, because it refers to the parts.
VM_FILTERS="agent-vm-mac agent-vm-ip agent-vm-private agent-vm-arp-mac agent-vm-arp-ip agent-vm-arp-target agent-vm"

# The key that opens the VM, and the VM's host key, live outside the repo.
STATE_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/agent-vm"
CACHE_DIR="${XDG_CACHE_HOME:-$HOME/.cache}/agent-vm"

AGENT_VM_DIR=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
PORT_RULE_SOURCE="$AGENT_VM_DIR/host/60-agent-vm.rules"
PORT_RULE_FILE=/etc/udev/rules.d/60-agent-vm.rules

export LIBVIRT_DEFAULT_URI=qemu:///system

# Runs ssh or scp against the VM.
#
# The connection goes over a virtual socket between the workstation and the
# VM. It does not cross any network. The options ignore my own SSH config,
# offer only the VM's key, and refuse to forward my SSH agent.
vm_run() {
  local tool=$1
  shift
  "$tool" -F none \
    -o "ProxyCommand=socat - VSOCK-CONNECT:${VM_CID}:22" \
    -o HostKeyAlias=agent-vm \
    -o "UserKnownHostsFile=${STATE_DIR}/known_hosts" \
    -o StrictHostKeyChecking=accept-new \
    -o "IdentityFile=${STATE_DIR}/id_ed25519" \
    -o IdentitiesOnly=yes \
    -o IdentityAgent=none \
    -o ForwardAgent=no \
    -o ForwardX11=no \
    -o ServerAliveInterval=30 \
    "$@"
}

# Joins its arguments into one string the VM's shell reads back as the
# same arguments.
vm_quote() {
  local quoted=''
  local word
  for word in "$@"; do
    quoted+=$(printf '%q ' "$word")
  done
  printf '%s' "$quoted"
}

# True when the rule file for the VM's port is installed and current.
port_rule_is_installed() {
  cmp -s "$PORT_RULE_SOURCE" "$PORT_RULE_FILE"
}

# True when the kernel holds the drop rule on the VM's port right now.
# A normal user can read this.
port_rule_is_live() {
  local rules
  rules=$(tc filter show dev "$VM_TAP" ingress 2>/dev/null) || return 1
  grep -q -E 'dst_mac 01:80:c2:00:00:00/(44|ff:ff:ff:ff:ff:f0)' <<<"$rules" || return 1
  grep -q 'gact action drop' <<<"$rules"
}

# True when libvirt reports the filter bound to the VM's port.
filter_is_bound() {
  local binding
  binding=$(virsh nwfilter-binding-dumpxml "$VM_TAP" 2>/dev/null) || return 1
  grep -q "<filterref filter='agent-vm'" <<<"$binding"
}

port_rule_instructions() {
  cat >&2 <<EOF

The VM's network port needs one rule on this workstation, and installing
it needs root, once. Read the file first, then install it:

  cat $PORT_RULE_SOURCE
  sudo install -m 0644 -o root -g root $PORT_RULE_SOURCE $PORT_RULE_FILE
  sudo udevadm control --reload

README.md in this folder explains what the rule closes.
EOF
}

# Waits until the VM answers over the virtual socket.
vm_wait() {
  for _ in $(seq 1 60); do
    if vm_run ssh -o BatchMode=yes -o ConnectTimeout=3 agent@agent-vm true </dev/null 2>/dev/null; then
      return 0
    fi
    sleep 2
  done
  echo "$VM_NAME did not answer in time." >&2
  return 1
}

# Starts the VM if it is off, then waits until it answers.
#
# It refuses to start the VM while the port rule is not installed. If it
# starts the VM and the port came up without the rule or without the
# filter, it stops the VM again. If the VM is already running that way, it
# refuses to connect.
vm_up() {
  local started=no
  if [ "$(virsh domstate "$VM_NAME" 2>/dev/null || true)" != running ]; then
    if ! port_rule_is_installed; then
      echo "$VM_NAME is off, and it stays off until the rule for its port is installed." >&2
      port_rule_instructions
      return 1
    fi
    echo "Starting $VM_NAME." >&2
    virsh start "$VM_NAME" >/dev/null
    started=yes
    sleep 1
  fi
  if ! port_rule_is_live || ! filter_is_bound; then
    if [ "$started" = yes ]; then
      virsh destroy "$VM_NAME" >/dev/null
      echo "The port came up without its rule or its filter, so $VM_NAME was stopped again." >&2
    else
      echo "$VM_NAME is running without the rule on its port, or without its filter. Shut it down first:" >&2
      echo "  virsh -c $LIBVIRT_DEFAULT_URI shutdown $VM_NAME" >&2
    fi
    port_rule_is_installed || port_rule_instructions
    return 1
  fi
  vm_wait
}

# The workstation's internet-facing interface: the one the VM's network
# forwards through, or the default route's before that network exists.
vm_uplink() {
  local uplink
  uplink=$(virsh net-dumpxml "$VM_NETWORK" 2>/dev/null | sed -n "s/.*<forward dev='\([^']*\)'.*/\1/p")
  if [ -z "$uplink" ]; then
    uplink=$(ip -4 route show default | awk '!seen { for (i = 1; i < NF; i++) if ($i == "dev") { print $(i + 1); seen = 1 } }')
  fi
  [ -n "$uplink" ] || return 1
  printf '%s\n' "$uplink"
}

# Prints the public IPv4 address of the home connection, or fails.
#
# It asks Cloudflare's trace page, which echoes the caller's address. The
# request is tied to the interface the VM's traffic leaves through, so a
# VPN app on the workstation can't change the answer. The workstation asks.
# The VM's own answer is never written into the filter.
home_address() {
  local uplink address
  uplink=$(vm_uplink) || return 1
  address=$(curl -4 -fsS --max-time 10 --interface "$uplink" https://www.cloudflare.com/cdn-cgi/trace 2>/dev/null | sed -n 's/^ip=//p') || return 1
  [[ $address =~ ^[0-9]{1,3}(\.[0-9]{1,3}){3}$ ]] || return 1
  printf '%s\n' "$address"
}

# The same question, asked from inside the VM. Used only to compare.
home_address_from_vm() {
  local address
  address=$(vm_run ssh -o BatchMode=yes agent@agent-vm \
    "curl -4 -fsS --max-time 10 https://www.cloudflare.com/cdn-cgi/trace" </dev/null 2>/dev/null | sed -n 's/^ip=//p') || return 1
  [[ $address =~ ^[0-9]{1,3}(\.[0-9]{1,3}){3}$ ]] || return 1
  printf '%s\n' "$address"
}

# The address the VM's definition holds right now.
home_address_stored() {
  virsh dumpxml --inactive "$VM_NAME" 2>/dev/null | sed -n "s/.*name='HOME_ADDRESS' value='\([^']*\)'.*/\1/p"
}
