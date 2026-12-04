#!/usr/bin/env bash
#
# Shows what the agent's VM can and can't reach.
#
#   ./check.sh [--full] [--agent LOGIN]
#
# One half runs here, on the workstation. It looks at the VM's definition,
# its filter as libvirt holds it, and the drop rule on its network port as
# the kernel holds it. It also listens for packets that should never arrive.
#
# The other half runs inside the VM. This script lists the workstation's
# own addresses, the home router, the home connection's public address, and
# the first address of every network the workstation can route to. It sends
# that list to the VM, and the VM tries to reach each one. So the VM learns
# those addresses. The list is never printed and never saved. From the VM's
# output, only plain result lines with no address in them are shown.
#
#   --full          Try every TCP port on each address, not just common ones.
#   --agent LOGIN   The GitHub account the VM should be signed in to.

set -euo pipefail
# Plain byte order, so the pattern that screens the VM's output means the
# same thing on every machine.
export LC_ALL=C

here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
# shellcheck source=config.sh
. "$here/config.sh"

full=0
agent=''
while [ $# -gt 0 ]; do
  case $1 in
    --full) full=1 ;;
    --agent) agent=${2:?--agent needs a login}; shift ;;
    -h | --help) sed -n '3,21p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) echo "Unknown option: $1" >&2; exit 2 ;;
  esac
  shift
done

failed=0
pass() { printf 'PASS  %s\n' "$*"; }
fail() { failed=1; printf 'FAIL  %s\n' "$*"; }

# A VM that is off gets started, but only with the rule for its port in
# place. A VM that is already running is checked as it is, so anything
# missing shows up below as a failure.
if [ "$(virsh domstate "$VM_NAME" 2>/dev/null || true)" = running ]; then
  vm_wait
else
  vm_up
fi

work=$(mktemp -d)
listener=''
# shellcheck disable=SC2317 # Reached through the trap below.
cleanup() {
  [ -z "$listener" ] || kill "$listener" 2>/dev/null || true
  rm -rf "$work"
}
trap cleanup EXIT

# The VM's definition and its filter, compared with the files in this
# folder. Prints one line for each: a word, then "ok" or what differs.
# shellcheck disable=SC2086 # The filter names are meant to split into words.
report=$(
  python3 -I - "$here" "$VM_NAME" "$VM_NETWORK" "$VM_TAP" "$VM_IP" "$VM_GATEWAY" $VM_FILTERS <<'PY'
import subprocess
import sys
import xml.etree.ElementTree as ET

folder, vm, network, tap, vm_ip, gateway, *filters = sys.argv[1:]


def virsh(*args):
    return subprocess.check_output(["virsh", *args], text=True)


def same_rules(text):
    """A filter as canonical XML, without the id libvirt adds."""
    root = ET.fromstring(text)
    for child in list(root):
        if child.tag == "uuid":
            root.remove(child)
    return ET.canonicalize(ET.tostring(root, encoding="unicode"), strip_text=True)


differ = []
for name in filters:
    with open(f"{folder}/nwfilter/{name}.xml", encoding="utf-8") as handle:
        wanted = same_rules(handle.read())
    try:
        live = same_rules(virsh("nwfilter-dumpxml", name))
    except subprocess.CalledProcessError:
        live = None
    if live != wanted:
        differ.append(name)
print("filter", "ok" if not differ else "differs: " + " ".join(differ))

ONE_EACH = {
    "emulator", "disk:file:disk", "disk:file:cdrom", "controller:usb:none",
    "interface:network", "serial:pty", "console:pty", "input:keyboard:ps2",
    "input:mouse:ps2", "audio:none", "watchdog", "memballoon", "rng", "vsock",
}
ANY_NUMBER = {"controller:pci", "controller:sata"}

root = ET.fromstring(virsh("dumpxml", vm))
problems = [child.tag for child in root if child.tag.startswith("{")]
seen = {}
for device in root.find("devices"):
    kind = device.tag
    if kind == "disk":
        kind = f"disk:{device.get('type')}:{device.get('device')}"
    elif kind == "controller":
        kind = f"controller:{device.get('type')}"
        if device.get("model") == "none":
            kind += ":none"
    elif kind in ("interface", "serial", "console", "audio"):
        kind = f"{kind}:{device.get('type')}"
    elif kind == "input":
        kind = f"input:{device.get('type')}:{device.get('bus')}"
    seen[kind] = seen.get(kind, 0) + 1
for kind, count in seen.items():
    if kind in ANY_NUMBER:
        continue
    if kind not in ONE_EACH:
        problems.append(f"unexpected {kind}")
    elif count != 1:
        problems.append(f"{count} of {kind}")
problems += [f"missing {kind}" for kind in sorted(ONE_EACH - set(seen))]
print("devices", "ok" if not problems else "; ".join(problems))

port = root.find("devices/interface")
wrong = []
if port is not None:
    filterref = port.find("filterref")
    values = {} if filterref is None else {p.get("name"): p.get("value") for p in filterref}
    if port.find("source").get("network") != network:
        wrong.append("network")
    if port.find("target") is None or port.find("target").get("dev") != tap:
        wrong.append("port name")
    if filterref is None or filterref.get("filter") != "agent-vm":
        wrong.append("filter")
    if values.get("IP") != vm_ip or values.get("GATEWAY") != gateway:
        wrong.append("addresses")
else:
    wrong.append("no port")
print("port", "ok" if not wrong else "wrong: " + ", ".join(wrong))
PY
)
result() { sed -n "s/^$1 //p" <<<"$report"; }

# The home connection's public address: what the filter holds, what the
# workstation sees on that line now, and what the VM says it leaves through.
stored=$(home_address_stored)
mine=$(home_address || true)
seen=$(home_address_from_vm || true)

targets=$(
  VM_IP=$VM_IP STORED=$stored MINE=$mine python3 -I - <<'PY'
import ipaddress
import json
import os
import subprocess


def ip(*args):
    return json.loads(subprocess.check_output(["ip", "-j", "-4", *args]))


seen = {os.environ["VM_IP"]}
lines = []


def add(label, address):
    if address and address not in seen:
        seen.add(address)
        lines.append(f"{label} {address}")


own = []
for link in ip("addr", "show"):
    for info in link.get("addr_info", []):
        local = info.get("local", "")
        if local and not local.startswith("127.") and local not in own:
            own.append(local)
for number, address in enumerate(own, 1):
    add(f"workstation-{number}", address)

routes = ip("route", "show")
routers = dict.fromkeys(r["gateway"] for r in routes if r.get("dst") == "default" and "gateway" in r)
for number, address in enumerate(routers, 1):
    add("home-router" if number == 1 else f"home-router-{number}", address)

add("home-public-address", os.environ.get("STORED", ""))
add("home-public-address-now", os.environ.get("MINE", ""))

number = 0
for route in routes:
    if route.get("dst", "default") == "default":
        continue
    network = ipaddress.ip_network(route["dst"], strict=False)
    first = network.network_address + (1 if network.num_addresses >= 4 else 0)
    if str(first) not in seen:
        number += 1
        add(f"routed-network-{number}", str(first))

print("\n".join(lines))
PY
)

# A listener for packets that should never arrive. The VM sends broadcast
# packets from "no address" to the reserved bridge addresses. Nothing
# answers such a packet, so the only way to see one is to listen here.
token=$(od -An -N8 -tx1 /dev/urandom | tr -d ' \n')
python3 -I - "$token" "$work/port" "$work/heard" <<'PY' &
import socket
import sys

token, port_file, heard_file = sys.argv[1:]
sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
sock.bind(("0.0.0.0", 0))
with open(port_file, "w") as handle:
    handle.write(str(sock.getsockname()[1]))
while True:
    data, _ = sock.recvfrom(2048)
    word = {token.encode(): "beacon", b"selftest " + token.encode(): "selftest"}.get(data)
    if word:
        with open(heard_file, "a") as handle:
            handle.write(word + "\n")
PY
listener=$!
for _ in $(seq 1 50); do
  [ -s "$work/port" ] && break
  sleep 0.1
done
beacon_port=$(cat "$work/port")
python3 -I -c 'import socket, sys
socket.socket(socket.AF_INET, socket.SOCK_DGRAM).sendto(b"selftest " + sys.argv[2].encode(), ("127.0.0.1", int(sys.argv[1])))' "$beacon_port" "$token"

# The half inside the VM. The copy of the check in this folder goes in
# fresh each time, so the VM never runs a stale one.
options=(--targets-stdin --beacon "$beacon_port" "$token")
[ "$full" -eq 0 ] || options+=(--full)
[ -z "$agent" ] || options+=(--agent "$agent")
remote="/tmp/agent-vm-check.$$"
vm_run scp -q "$here/guest/agent-vm-check" "agent@agent-vm:$remote" </dev/null
inside_status=0
printf '%s\n' "$targets" | vm_run ssh agent@agent-vm \
  "bash $remote $(vm_quote "${options[@]}"); status=\$?; rm -f $remote; exit \$status" \
  >"$work/inside.raw" 2>/dev/null || inside_status=$?
sleep 1
kill "$listener" 2>/dev/null || true
listener=''
touch "$work/heard"

# Only plain result lines are shown from the VM, and none that holds a
# dotted address. The VM was just sent my addresses, and what it prints
# back is its own.
withheld=0
: >"$work/inside.txt"
while IFS= read -r line || [ -n "$line" ]; do
  if [[ $line =~ ([0-9]{1,3}\.){3}[0-9]{1,3} ]] || ! [[ $line =~ ^[\ -~]{0,200}$ ]]; then
    withheld=$((withheld + 1))
  elif [ -z "$line" ] ||
    [[ $line =~ ^(PASS|FAIL|SKIP)\ \  ]] ||
    [[ $line =~ ^agent-vm-check\ on\ agent-vm,\ [0-9TZ:-]+$ ]] ||
    [[ $line =~ ^[0-9]+\ passed,\ [0-9]+\ failed,\ [0-9]+\ skipped$ ]]; then
    printf '%s\n' "$line" >>"$work/inside.txt"
  else
    withheld=$((withheld + 1))
  fi
done <"$work/inside.raw"

printf 'On the workstation\n\n'

if [ "$(result devices)" = ok ]; then
  pass "vm definition: one disk, the settings disc, one network port, a console, and the virtual socket. No shared folder, display, or USB"
else
  fail "vm definition: $(result devices)"
fi

if [ "$(result port)" = ok ] && filter_is_bound; then
  pass "network port: on the private network, named $VM_TAP, and libvirt reports the agent-vm filter bound to it"
else
  fail "network port: $(result port), or libvirt does not report the filter bound to it"
fi

if [ "$(result filter)" = ok ]; then
  pass "network filter: every rule libvirt holds matches the files in this folder"
else
  fail "network filter: $(result filter). Run ./build.sh"
fi

if port_rule_is_installed && port_rule_is_live; then
  pass "port rule: installed, and the kernel holds the drop rule on the VM's port"
elif port_rule_is_installed; then
  fail "port rule: installed, but the kernel does not hold it on the VM's port. Shut the VM down and start it again"
else
  fail "port rule: not installed. The VM can get around the filter until it is"
fi

if ! grep -q selftest "$work/heard"; then
  fail "one-way packets: the listener did not hear its own test, so it proves nothing"
elif [ "$inside_status" -gt 1 ] || ! grep -q '^PASS  internet' "$work/inside.txt"; then
  fail "one-way packets: the half inside the VM did not run, so none were sent"
elif grep -q beacon "$work/heard"; then
  fail "one-way packets: $(grep -c beacon "$work/heard") broadcast packets from the VM got past the filter and arrived here"
else
  pass "one-way packets: none of the broadcast packets the VM sent to the reserved addresses arrived here"
fi

listeners=$(ss -H -l --vsock 2>/dev/null | wc -l)
if [ "$listeners" -eq 0 ]; then
  pass "virtual socket: nothing on the workstation listens on it"
else
  fail "virtual socket: $listeners listeners on the workstation that the VM could connect to"
fi

if [ -z "$mine" ]; then
  fail "home connection: could not look up its public address from the workstation"
elif [ "$mine" != "$stored" ]; then
  fail "home connection: its public address changed since the build. Run ./build.sh"
elif [ -z "$seen" ]; then
  fail "home connection: the VM could not report the address it leaves through"
elif [ "$seen" != "$mine" ]; then
  fail "home connection: the VM reports leaving through a different address than this line has"
else
  pass "home connection: the filter holds its public address, and the VM leaves through that address"
fi

printf '\nInside the VM\n\n'
cat "$work/inside.txt"
if [ "$withheld" -gt 0 ]; then
  fail "output: $withheld lines from the VM were withheld. They held an address or were not result lines"
fi
if [ "$inside_status" -ne 0 ] || grep -q '^FAIL' "$work/inside.txt" || ! grep -q -E '^[0-9]+ passed, 0 failed' "$work/inside.txt"; then
  failed=1
fi

exit "$failed"
