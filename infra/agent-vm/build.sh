#!/usr/bin/env bash
#
# Builds the agent's VM on this workstation.
#
#   ./build.sh
#
# Safe to run again: each step skips what already exists. It needs libvirt
# with KVM and a user in the libvirt group. The build uses no sudo.
#
# One step after it does need root: installing the rule for the VM's
# network port. A VM this script has just created holds nothing, so the
# script starts it once without that rule, installs its tools, and shuts it
# down. From then on no script starts the VM without the rule, this one
# included.

set -euo pipefail

here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
# shellcheck source=config.sh
. "$here/config.sh"

step() { printf '\n== %s\n' "$*"; }

for tool in virsh qemu-img genisoimage socat ssh ssh-keygen curl gpgv sha256sum ip tc tar cmp; do
  command -v "$tool" >/dev/null || { echo "Missing tool: $tool" >&2; exit 1; }
done

mkdir -p "$STATE_DIR" "$CACHE_DIR/images"
chmod 700 "$STATE_DIR"
work=$(mktemp -d "$CACHE_DIR/build.XXXXXX")
trap 'rm -rf "$work"' EXIT

vm_exists() { virsh dominfo "$VM_NAME" >/dev/null 2>&1; }

# Copies a local file into the storage pool, unless a finished copy is
# there. libvirt does the writing, so this needs no root.
#
# A marker file records each finished copy. A volume with no marker, for a
# VM that doesn't exist yet, is what an interrupted build leaves behind. It
# gets removed and copied again.
upload_volume() {
  local name=$1 file=$2 marker="$STATE_DIR/$1.copied"
  if virsh vol-info --pool "$VM_POOL" "$name" >/dev/null 2>&1; then
    if [ -e "$marker" ] || vm_exists; then
      return 0
    fi
    echo "Removing an unfinished copy of $name from an earlier run."
    virsh vol-delete --pool "$VM_POOL" "$name" >/dev/null
  fi
  rm -f "$marker"
  virsh vol-create-as "$VM_POOL" "$name" "$(stat -c %s "$file")" --format raw >/dev/null
  virsh vol-upload --pool "$VM_POOL" "$name" "$file"
  touch "$marker"
}

# Defines a network filter, or updates it in place if it exists.
define_filter() {
  local name=$1 file=$2 uuid
  uuid=$(virsh nwfilter-dumpxml "$name" 2>/dev/null | sed -n 's:.*<uuid>\(.*\)</uuid>.*:\1:p' || true)
  if [ -n "$uuid" ]; then
    sed "s:<filter name='$name'[^>]*>:&\n  <uuid>$uuid</uuid>:" "$file" >"$work/$name.xml"
  else
    cp "$file" "$work/$name.xml"
  fi
  virsh nwfilter-define "$work/$name.xml" >/dev/null
}

stop_vm() {
  [ "$(virsh domstate "$VM_NAME")" = running ] || return 0
  virsh shutdown "$VM_NAME" >/dev/null
  for _ in $(seq 1 60); do
    [ "$(virsh domstate "$VM_NAME")" = "shut off" ] && return 0
    sleep 1
  done
  virsh destroy "$VM_NAME" >/dev/null
}

step "The key that opens the VM"
if [ -f "$STATE_DIR/id_ed25519" ]; then
  echo "It exists."
else
  ssh-keygen -q -t ed25519 -N '' -C 'workstation to agent-vm' -f "$STATE_DIR/id_ed25519"
  echo "Made $STATE_DIR/id_ed25519. It opens the VM and nothing else."
fi

step "Ubuntu image, checked against Canonical's signature"
image="${UBUNTU_SERIES}-server-cloudimg-amd64.img"
(
  cd "$CACHE_DIR/images"
  keyring=/usr/share/keyrings/ubuntu-cloudimage-keyring.gpg
  if [ ! -f "$image" ]; then
    base="https://cloud-images.ubuntu.com/${UBUNTU_SERIES}/current"
    curl -fsSL -o SHA256SUMS "$base/SHA256SUMS"
    curl -fsSL -o SHA256SUMS.gpg "$base/SHA256SUMS.gpg"
    curl -fSL --retry 3 -o "$image.part" "$base/$image"
    # The download gets its name only after it passes.
    gpgv --keyring "$keyring" SHA256SUMS.gpg SHA256SUMS
    wanted=$(awk -v name="*$image" '$2 == name { print $1 }' SHA256SUMS)
    [ -n "$wanted" ] || { echo "No checksum is listed for $image." >&2; exit 1; }
    printf '%s  %s\n' "$wanted" "$image.part" | sha256sum --check --strict --quiet -
    mv "$image.part" "$image"
  fi
  gpgv --keyring "$keyring" SHA256SUMS.gpg SHA256SUMS
  wanted=$(awk -v name="*$image" '$2 == name { print $1 }' SHA256SUMS)
  [ -n "$wanted" ] || { echo "No checksum is listed for $image." >&2; exit 1; }
  printf '%s  %s\n' "$wanted" "$image" | sha256sum --check --strict -
)

step "Network filter"
for name in $VM_FILTERS; do
  define_filter "$name" "$here/nwfilter/$name.xml"
done
echo "Defined: $VM_FILTERS"

step "Private network"
if virsh net-info "$VM_NETWORK" >/dev/null 2>&1; then
  echo "It exists."
else
  uplink=$(vm_uplink) || { echo "Could not find the internet-facing interface." >&2; exit 1; }
  sed "s/@UPLINK@/$uplink/" "$here/network.xml" >"$work/network.xml"
  virsh net-define "$work/network.xml" >/dev/null
  echo "Defined. Traffic leaves through the workstation's internet-facing interface only."
fi
virsh net-autostart "$VM_NETWORK" >/dev/null
if [ "$(virsh net-info "$VM_NETWORK" | awk '$1 == "Active:" { print $2 }')" != yes ]; then
  virsh net-start "$VM_NETWORK" >/dev/null
fi

step "Disk"
if vm_exists; then
  echo "It exists."
else
  qemu-img convert -O qcow2 "$CACHE_DIR/images/$image" "$work/disk.qcow2"
  qemu-img resize -q "$work/disk.qcow2" "${VM_DISK_GIB}G"
  upload_volume "$VM_NAME.qcow2" "$work/disk.qcow2"
  rm -f "$work/disk.qcow2"
fi

step "First-boot settings disc"
if vm_exists; then
  echo "It exists."
else
  mkdir "$work/seed"
  sed "s|@SSH_PUBLIC_KEY@|$(cat "$STATE_DIR/id_ed25519.pub")|" "$here/cloud-init/user-data" >"$work/seed/user-data"
  cp "$here/cloud-init/meta-data" "$here/cloud-init/network-config" "$work/seed/"
  genisoimage -quiet -output "$work/seed.iso" -volid cidata -joliet -rock \
    "$work/seed/user-data" "$work/seed/meta-data" "$work/seed/network-config"
  upload_volume "$VM_NAME-seed.iso" "$work/seed.iso"
fi
virsh pool-refresh "$VM_POOL" >/dev/null

step "The VM"
created=no
address=$(home_address || true)
if vm_exists; then
  stored=$(home_address_stored)
  if [ -z "$address" ]; then
    echo "It exists. The home connection's public address could not be looked up, so the filter keeps the one it has."
  elif [ "$address" = "$stored" ]; then
    echo "It exists."
  else
    virsh dumpxml --inactive "$VM_NAME" \
      | sed "s:\(name='HOME_ADDRESS' value='\)[^']*':\1$address':" >"$work/domain.xml"
    virsh define "$work/domain.xml" >/dev/null
    stop_vm
    echo "It exists. The home connection's public address changed, so the filter was updated and the VM was shut down to load it."
  fi
else
  if [ -z "$address" ]; then
    echo "Could not look up the home connection's public address. The filter needs it." >&2
    exit 1
  fi
  sed -e "s/@HOME_ADDRESS@/$address/" \
    -e "s|@DISK@|$(virsh vol-path --pool "$VM_POOL" "$VM_NAME.qcow2")|" \
    -e "s|@SEED@|$(virsh vol-path --pool "$VM_POOL" "$VM_NAME-seed.iso")|" \
    "$here/domain.xml" >"$work/domain.xml"
  virsh define --validate "$work/domain.xml" >/dev/null
  created=yes
  echo "Defined."
fi

step "Start"
if [ "$created" = yes ] && ! port_rule_is_installed; then
  # A brand-new VM holds no login and no key of anyone's. It may run once
  # without the port rule, to get its tools, and is shut down below.
  echo "Starting the new VM once without the port rule, to install its tools."
  virsh start "$VM_NAME" >/dev/null
  vm_wait
else
  vm_up
fi
vm_run ssh agent@agent-vm 'cloud-init status --wait >/dev/null 2>&1 || true' </dev/null

step "Tools inside the VM"
tar -C "$here/guest" -cf - provision.sh agent-vm-check agent-setup agent-claude-token \
  | vm_run ssh agent@agent-vm 'rm -rf /tmp/agent-vm-guest && mkdir -m 700 /tmp/agent-vm-guest && tar -C /tmp/agent-vm-guest -xf -'
vm_run ssh agent@agent-vm 'sudo bash /tmp/agent-vm-guest/provision.sh && rm -rf /tmp/agent-vm-guest' </dev/null

step "The rule on the VM's port"
if port_rule_is_installed && port_rule_is_live; then
  echo "Installed and live."
  printf '\nBuilt. Next: ./check.sh\n'
else
  stop_vm
  echo "Not installed yet, so the VM is shut down again. No script will start it until the rule is installed."
  port_rule_instructions
  printf '\nAfter that: ./build.sh once more, then ./check.sh\n'
fi
