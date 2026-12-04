#!/usr/bin/env bash
#
# Shows a dev server that runs inside the VM in a browser on the workstation.
#
#   ./forward.sh 4321        then open http://localhost:4321
#
# The workstation opens the port in the VM. The VM can't open a port on the
# workstation. Stop it with Ctrl-C.
#
# The page comes from the VM, and it runs in my browser, on my workstation.
# Its scripts can ask my browser to send requests to local addresses, the
# way any web page can. So I open it only in a browser profile that has no
# logins and that I use for nothing else. Screenshots made inside the VM
# are the safer way to look at a page.

set -euo pipefail

here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
# shellcheck source=config.sh
. "$here/config.sh"

port=${1:?Give a port number, like 4321}
[[ $port =~ ^[0-9]+$ ]] || { echo "Not a port number: $port" >&2; exit 2; }

vm_up
{
  echo "http://localhost:$port now shows port $port in the VM."
  echo "Open it in a browser profile with no logins. The page comes from the VM."
} >&2
vm_run ssh -N -L "127.0.0.1:${port}:127.0.0.1:${port}" agent@agent-vm
