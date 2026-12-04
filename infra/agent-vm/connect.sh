#!/usr/bin/env bash
#
# Opens a shell in the agent's VM, or runs one command there.
#
#   ./connect.sh
#   ./connect.sh 'agent-vm-check --help'
#
# It starts the VM first if it is off. A command is one string, read by the
# VM's shell, the same as with ssh.
#
# It refuses to connect while the rule on the VM's port, or its filter, is
# missing.

set -euo pipefail

here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
# shellcheck source=config.sh
. "$here/config.sh"

vm_up
vm_run ssh agent@agent-vm "$@"
