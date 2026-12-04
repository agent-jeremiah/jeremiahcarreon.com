#!/usr/bin/env bash
#
# Deletes the agent's VM, its disk, its network, and its filter.
#
#   ./remove.sh --yes
#
# Everything inside the VM is lost: the agent's SSH key, its GitHub CLI
# token, and the Claude token. Deleting the VM does not cancel any of them.
# Afterwards, remove the key from the agent's GitHub account, revoke GitHub
# CLI under that account's authorized apps, and revoke the Claude token.
#
# Kept: the downloaded Ubuntu image, the key that opens the VM, and the
# rule file in /etc/udev/rules.d, so build.sh can make a new one.

set -euo pipefail

here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
# shellcheck source=config.sh
. "$here/config.sh"

if [ "${1:-}" != --yes ]; then
  echo "This deletes the VM and everything in it. To go ahead: ./remove.sh --yes" >&2
  exit 1
fi

quiet() { "$@" >/dev/null 2>&1 || true; }

quiet virsh destroy "$VM_NAME"
quiet virsh undefine "$VM_NAME"
quiet virsh vol-delete --pool "$VM_POOL" "$VM_NAME.qcow2"
quiet virsh vol-delete --pool "$VM_POOL" "$VM_NAME-seed.iso"
quiet virsh net-destroy "$VM_NETWORK"
quiet virsh net-undefine "$VM_NETWORK"
# The main filter goes first, because it refers to the others.
for name in agent-vm $VM_FILTERS; do
  quiet virsh nwfilter-undefine "$name"
done
rm -f "$STATE_DIR/known_hosts" "$STATE_DIR"/*.copied

# Say "removed" only if it is true.
left=''
virsh dominfo "$VM_NAME" >/dev/null 2>&1 && left+=' the VM,'
virsh vol-info --pool "$VM_POOL" "$VM_NAME.qcow2" >/dev/null 2>&1 && left+=' its disk,'
virsh vol-info --pool "$VM_POOL" "$VM_NAME-seed.iso" >/dev/null 2>&1 && left+=' its settings disc,'
virsh net-info "$VM_NETWORK" >/dev/null 2>&1 && left+=' its network,'
for name in $VM_FILTERS; do
  virsh nwfilter-dumpxml "$name" >/dev/null 2>&1 && left+=" filter $name,"
done
if [ -n "$left" ]; then
  echo "Still there:${left%,}. Look at it with virsh before trusting that the VM is gone." >&2
  exit 1
fi
echo "Removed."
