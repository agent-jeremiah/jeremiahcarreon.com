#!/usr/bin/env bash
#
# Shows that the filter is what keeps the VM away from the workstation.
#
#   ./control-run.sh --yes
#
# It takes the filter off the VM's port, runs the check, puts the filter
# back, and runs the check again. With the filter off, the workstation
# should answer. With it back on, nothing should.
#
# While the first check runs, the VM can reach the workstation. That was 16
# seconds when it was measured, and the script prints the time of each run.
# So it runs only on a VM that is running and holds no login yet: no GitHub
# sign-in and no Claude token.

set -euo pipefail

here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
# shellcheck source=config.sh
. "$here/config.sh"

if [ "${1:-}" != --yes ]; then
  sed -n '3,14p' "$0" | sed 's/^# \{0,1\}//' >&2
  exit 1
fi

if [ "$(virsh domstate "$VM_NAME" 2>/dev/null || true)" != running ]; then
  echo "$VM_NAME is not running." >&2
  exit 1
fi
vm_wait
if ! vm_run ssh agent@agent-vm \
  'test ! -e ~/.config/gh/hosts.yml && test ! -e ~/.config/agent-vm/claude-token && test ! -e ~/.claude/.credentials.json' </dev/null; then
  echo "The VM holds a login. This test is only for a VM that holds none." >&2
  exit 1
fi
if ! filter_is_bound; then
  echo "The filter is not on the VM's port to begin with. Shut the VM down and start it again." >&2
  exit 1
fi

work=$(mktemp -d)
virsh nwfilter-binding-dumpxml "$VM_TAP" >"$work/binding.xml"
restore() {
  if ! filter_is_bound; then
    virsh nwfilter-binding-create "$work/binding.xml" >/dev/null || {
      echo "COULD NOT PUT THE FILTER BACK. Shut the VM down now: virsh -c $LIBVIRT_DEFAULT_URI destroy $VM_NAME" >&2
    }
  fi
  rm -rf "$work"
}
trap restore EXIT

count() { grep -c -E "^$1  (workstation|home|routed)-" "$2" || true; }

echo "Filter off."
start=$(date +%s)
virsh nwfilter-binding-delete "$VM_TAP" >/dev/null
"$here/check.sh" >"$work/off.txt" 2>&1 || true
virsh nwfilter-binding-create "$work/binding.xml" >/dev/null
echo "Filter back on. It was off for $(($(date +%s) - start)) seconds."
"$here/check.sh" >"$work/on.txt" 2>&1 || true

answered_off=$(count FAIL "$work/off.txt")
silent_off=$(count PASS "$work/off.txt")
answered_on=$(count FAIL "$work/on.txt")
silent_on=$(count PASS "$work/on.txt")
printf '\nWith the filter off: %s addresses answered, %s stayed silent.\n' "$answered_off" "$silent_off"
printf 'With the filter on:  %s addresses answered, %s stayed silent.\n' "$answered_on" "$silent_on"

# Both runs must have tested the same addresses. No answers in a run that
# tested nothing would prove nothing.
total=$((answered_off + silent_off))
if [ "$total" -gt 0 ] && [ "$answered_off" -gt 0 ] && [ "$answered_on" -eq 0 ] && [ "$silent_on" -eq "$total" ]; then
  echo "The filter is what does the blocking."
else
  echo "That is not the expected result. Run ./check.sh and read it." >&2
  exit 1
fi
