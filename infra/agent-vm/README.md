# The agent's VM

These files build the machine the AI coding agent works in. [docs/agent-machine.md](../../docs/agent-machine.md) explains why it exists, what was tested, and what it doesn't prove. This page is how to use it.

The scripts in this folder run on my workstation, as my own user. The ones in `guest/` run inside the VM. It needs libvirt with KVM.

One step needs root on the workstation: installing a rule for the VM's network port. Everything else runs without sudo.

## Commands

| Command | What it does |
| --- | --- |
| `./build.sh` | Builds the VM. Safe to run again. |
| `./check.sh` | Shows what the VM can and can't reach. |
| `./connect.sh` | Opens a shell in the VM. Starts it first if it's off. |
| `./copy-in.sh <files> <folder in the VM>` | Copies files from the workstation into the VM. |
| `./forward.sh <port>` | Shows a dev server from the VM in my browser. |
| `./control-run.sh --yes` | Takes the filter off for the length of one check, to show that the filter is what blocks. That was 16 seconds when I measured it. Only for a VM that holds no login. |
| `./remove.sh --yes` | Deletes the VM, its disk, its network, and its filter. |

To turn the VM off: `virsh -c qemu:///system shutdown agent-vm`. It doesn't start with the workstation. `connect.sh` starts it when needed.

## First use

1. `./build.sh`. It builds the VM, installs the tools inside it, and shuts it down again.
2. Read `host/60-agent-vm.rules`, then install it. This is the step that needs root:

   ```sh
   sudo install -m 0644 -o root -g root host/60-agent-vm.rules /etc/udev/rules.d/60-agent-vm.rules
   sudo udevadm control --reload
   ```

3. `./build.sh` once more, then `./check.sh`. Every line should say PASS, apart from the Claude and GitHub lines, which say SKIP until the next steps.
4. On the workstation, run `claude setup-token`. Anthropic's docs say that token can't fetch my claude.ai connectors and can't start a Remote Control session.
5. `./connect.sh`, then inside the VM run `agent-claude-token` and paste that token. Never run `/login` inside the VM.
6. Still inside the VM, run `agent-setup`. It makes the agent's SSH key, signs the GitHub CLI in as the agent's account, and sets git to commit as the agent.
7. Back on the workstation: `./check.sh --agent agent-jeremiah`. Now every line should say PASS. The push line says SKIP until the repo exists.

## Why the rule on the port

The filter on the VM's network port is a set of rules on a Linux bridge. A bridge has one gap: frames sent to 16 reserved addresses are handed straight to the machine that owns the bridge, and the filter never sees them. Through that gap the VM could reach the workstation over IPv6, and could send it one-way packets.

`host/60-agent-vm.rules` closes the gap. Each time the VM's port appears, it adds a rule on the port itself that drops frames sent to those addresses, before the bridge sees them.

The scripts hold this in place:

- `connect.sh`, `copy-in.sh`, and `forward.sh` won't start the VM without the rule file. They won't connect unless the kernel holds the rule on the port and libvirt reports the filter bound to it.
- `build.sh` follows the same rule, with one exception. A VM it has just created holds nothing, so it starts that VM once to install its tools, then shuts it down.
- `check.sh` reads the rule back from the kernel. It also has the VM send frames to the reserved addresses, and listens on the workstation for any that arrive.

Nothing watches between those moments. If something removed the rule while the VM was running, the next connect or check would catch it, not the moment it happened.

## What's in the folder

| File | What it is |
| --- | --- |
| `domain.xml` | The VM: 8 CPUs, 8 GB of memory, one disk, the first-boot settings disc, and one network port. No shared folder, display, or USB. |
| `network.xml` | A private network that holds only the workstation's side and the VM. |
| `nwfilter/` | The filter on the VM's network port, seven small files. It drops everything addressed to a private or local network. It uses no stock libvirt filter, so every rule is here. |
| `host/60-agent-vm.rules` | The rule for the VM's port. |
| `cloud-init/` | First-boot settings: one user, SSH over a virtual socket only, a fixed address, and public DNS servers. |
| `guest/provision.sh` | Installs the tools inside the VM. Its first lines say what checks each download. |
| `guest/agent-claude-token` | Stores the token Claude Code runs on. |
| `guest/agent-setup` | Signs the VM in to GitHub as the agent, the first time. |
| `guest/agent-vm-check` | The half of the check that runs inside the VM. |
| `config.sh` | Names and addresses shared by the scripts. |

## How I get in

SSH, over a virtual socket between the workstation and the VM. The VM doesn't listen for SSH on any network.

The key that opens the VM is in `~/.config/agent-vm/`. It opens the VM and nothing else. The scripts ignore my own SSH config, offer only that key, and refuse to forward my SSH agent.

## Updates

Ubuntu's security fixes and new versions of Claude Code install themselves overnight. For everything else, run this inside the VM now and then:

```sh
sudo apt update && sudo apt upgrade
```

`./build.sh` also updates the tools, and puts fresh copies of the `guest/` commands in the VM.

## Rules for me

- Don't sign in to a personal account inside the VM. That includes `/login` in Claude Code, which would bring my claude.ai connectors along.
- Don't copy personal keys or files in.
- Plain SSH only. No editor that attaches to a remote host. An editor like that runs its own server on the remote side and trusts what it says, and here the remote side is the agent's machine.
- A forwarded dev server runs the VM's page in my browser, on my workstation. I open it only in a browser profile that has no logins. Screenshots made inside the VM are the safer way to look at a page.
- Once the agent is signed in there, don't run the agent on this repo from the workstation. That's the whole point of the VM.
- The scripts in this folder run on my workstation with my rights. After the first commit, the agent can propose changes to them. A second AI session on my workstation reads every change to them line by line and reports to me before I approve it.
