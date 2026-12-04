#!/usr/bin/env bash
#
# Copies files or folders from the workstation into the VM.
#
#   ./copy-in.sh docs CLAUDE.md /home/agent/jeremiahcarreon.com/
#
# The last argument is the folder inside the VM. A symbolic link is copied
# as a link, never as the file it points to, so a stray link can't carry a
# personal file in. Look at what you copy all the same: nothing personal
# belongs in there.

set -euo pipefail

here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
# shellcheck source=config.sh
. "$here/config.sh"

if [ $# -lt 2 ]; then
  sed -n '3,10p' "$0" | sed 's/^# \{0,1\}//' >&2
  exit 2
fi

target=${*: -1}
members=()
for source in "${@:1:$#-1}"; do
  [ -e "$source" ] || { echo "No such file: $source" >&2; exit 1; }
  # --add-file keeps a name that starts with a dash from being read as an
  # option.
  members+=(-C "$(cd "$(dirname -- "$source")" && pwd)" "--add-file=$(basename -- "$source")")
done

vm_up
folder=$(vm_quote "$target")
tar -cf - "${members[@]}" | vm_run ssh agent@agent-vm "mkdir -p $folder && tar -C $folder -xf -"
