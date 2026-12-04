# Where the agent runs

Status: built on 2 December 2026. On 3 December 2026 I installed the port rule on my workstation, and the agent moved in. The check passed that day with the rule in place: 37 passed, 0 failed, 0 skipped.

The site says I approve every change. That only means something if the agent could not have approved its own work. So the agent runs on a machine where my GitHub login doesn't exist.

## The machine

- A virtual machine on my workstation. The files that build it are in [infra/agent-vm](../infra/agent-vm/).
- One user, `agent`.
- No shared folder. No display, so no shared clipboard. No USB.

Inside it:

- Claude Code, git, the GitHub CLI, Node, pnpm, Docker, and ShellCheck.

Added when the agent moved in:

- One token of mine that Claude Code runs on. Anthropic's docs say a token of this kind can't fetch the services I've connected to my Claude account and can't start a remote session.
- The GitHub CLI, signed in as the agent's own GitHub account, `agent-jeremiah`.
- The agent's own SSH key, made inside the VM. It pushes and signs the agent's commits. No copy of it exists on my side.
- A clone of the agent's fork of this repo.

Never inside it:

- My GitHub login, my SSH keys, or my signing key.
- A full sign-in to my Claude account. That would bring along every service I've connected to it.
- My browser, my password store, or any personal file.

## The network

The VM sits on a private network that holds two addresses: the workstation's side and the VM.

A filter on the VM's network port drops every packet addressed to a private or local network. That covers the workstation, my home network, the container networks on the workstation, and any VPN the workstation has joined. It also drops packets to my home connection's public address, so the VM can't go out and straight back in through my router. And it drops all of IPv6.

The filter runs on the workstation, outside the VM. The VM has no way to change it.

A filter on a Linux bridge has one gap. Frames sent to 16 reserved addresses skip it and go straight to the machine that owns the bridge. One more rule closes the gap: it sits on the VM's port itself and drops those frames before the bridge sees them. Installing it needs root on my workstation.

The VM has a fixed address and uses public DNS servers, so libvirt runs no DHCP server and no DNS server for it. Services on the workstation that listen on every address still listen on this network. The filter is what keeps the VM from them.

With the filter and the port rule both in place, the VM can reach the internet and has no direct path to anything on my side.

## How I get in

SSH, over a virtual socket between the workstation and the VM. That isn't a network connection, so the filter needs no exception for it. The VM doesn't listen for SSH on the network at all.

The socket works both ways. The VM could connect to anything on the workstation that listens on it. Nothing does, and the check fails if that changes.

The key that opens the VM opens nothing else.

Three scripts open a way in: `connect.sh`, `copy-in.sh`, and `forward.sh`. They won't start the VM unless the port rule is installed. They won't connect unless the kernel holds that rule on the port and libvirt reports the filter bound to it. `build.sh` follows the same rule, with one exception: a VM it has just created holds nothing, so it starts that VM once to install its tools and shuts it down again.

## How a change moves

1. I start a session in the VM and tell the agent what to build.
2. The agent commits with its own key and pushes to its own fork.
3. It opens a pull request against my repo. It has no write access there.
4. CI runs on the pull request with no secrets.
5. On my own machine, I review the tests in detail. For the rest, a second AI session reads the diff and gives me a summary. Then I approve the pull request or send it back.
6. I merge. CI checks the approval a second time, then deploys.

## How it's checked

`infra/agent-vm/check.sh` runs on the workstation, in two halves.

The first half is what the workstation can see for itself:

- The VM's definition has one disk, one network port, and no shared folder, display, or USB device.
- libvirt reports the filter bound to that port, and every rule it holds matches the files in the repo.
- The kernel holds the drop rule on the port.
- Nothing on the workstation listens on the virtual socket.
- The filter holds my home connection's public address, looked up from the workstation.
- None of the one-way packets the VM sends to the reserved addresses arrive. Nothing answers a packet like that, so the workstation listens for them.

The second half runs inside the VM. The script sends it a list of addresses: every IPv4 address the workstation has, my router, my connection's public address, and the first address of each network the workstation can route to. For each one, the VM tries a ping and a set of TCP ports. An address passes only if nothing comes back. A refused connection counts as an answer. The same half shows:

- The VM reaches github.com, so silence from the other addresses means something.
- Frames sent to the reserved bridge addresses get no answer.
- The workstation refuses the VM on the virtual socket.
- IPv6 has no way out.
- No shared folder is mounted, and `/home` holds only `agent`.
- No forwarded SSH agent is present, and the VM's SSH server would refuse one.

Once the agent has moved in, it also shows:

- Claude Code has a stored token and no account sign-in file.
- `gh` is signed in as the agent, and not as me.
- The VM's SSH key belongs to the agent's account.
- A push to my repo is refused.
- Commits use the agent's noreply address and are signed.

The script shows only plain result lines from the VM, and none that holds an address. So the output can go in the Phase 1 walkthrough.

## What was tested on the day it was built

The session that built the machine ran these on the last build of the day, before any login went into it. The port rule was not installed for any of them, because that needs root and the session had none.

- **The quick run.** 32 common TCP ports and a ping on each address. Nothing answered.
- **The full run.** Every TCP port on each address. Nothing answered.
- **A control run**, with `control-run.sh`. With the filter off for 16 seconds, the workstation's addresses answered, and so did my router and my connection's public address. With the filter back on, nothing answered. So the filter is what does the blocking.
- **The port sweep itself.** Pointed at an address that answers on every port, it counted all 65,535 answers, three runs in a row. An earlier version missed about 2 in 100 under load and was replaced.
- **Address lookups.** The VM could look up its gateway and no other address of the workstation. With the filter off, the workstation answered for its other addresses too.
- **The virtual socket.** The workstation refused the VM on each of the first 65,535 ports. The socket has more ports than that. The first half of the check covers the rest by confirming that nothing listens.
- **The guards.** With no port rule installed, `connect.sh`, `check.sh`, and a second run of `build.sh` each refused to start the VM. With the VM started by hand, `connect.sh` refused to connect.
- **The bridge gap, which was open.** A second agent session, reviewing the first build with fresh context, found it. On this build the check shows it two ways: 5 answers came back to 24 frames sent to the reserved addresses, and 6 one-way packets arrived on the workstation.

The fix for that gap was tested only in a copy of the setup inside the VM, where the session had root:

- With the drop rule on the port, no frame got an answer and no one-way packet arrived. Normal traffic still worked.
- A first fix, four kernel settings, was tried and dropped. It let the one-way packets through, and one of the settings was reset when another tool turned IPv6 off and on.
- A rule file added the drop rule by itself when a port with the right name appeared, and a normal user could read it back.

That left one test to run: the check on the workstation with the port rule installed. The VM stayed shut down until then.

## What was tested on 3 December

I installed the port rule on my workstation. Then I ran `check.sh --agent agent-jeremiah` with the rule in place. The check passed. The half inside the VM finished with 37 passed, 0 failed, and 0 skipped.

Two lines show whether the rule holds here: the reserved-address line and the one-way packet line. Both showed the gap on 2 December.

- The reserved-address line is in the half inside the VM. That half had no failed line, so this line passed.
- The one-way packet line is in the workstation's half, which prints no count. The check passes only when no line in either half fails, so this line passed too.

The lines about the agent's logins are in the half inside the VM. None of them failed, and none was skipped.

Anyone can check the public half. Every agent pull request comes from the agent's fork. GitHub shows the rules on `main` to everyone, though not the list of who may bypass them.

## Three ways to break it, and the rule for each

- SSH agent forwarding would lend the VM my keys. My side of the connection never offers it, and the VM's SSH server refuses it.
- An editor that attaches to a remote host runs its own server there and trusts what it says. I use plain SSH only.
- A dev server in the VM, opened in my everyday browser, would run the agent's page next to my logged-in sites. I open it only in a browser profile that has no logins. Screenshots made inside the VM are the safer way to look at a page.

One more rule covers the scripts themselves. They run on my workstation with my rights, and after the first commit the agent can propose changes to them. A second AI session on my workstation reads every change to them line by line and reports to me before I approve it.

## Before the agent could work here

The planning pages, the two design mocks, and the files that build this machine were written in Phase 0, in a session on my workstation. That session could reach my GitHub login. It made no commits, and there was no repo yet to push to. Those files entered the repo in the agent's first five pull requests, from this machine, and I approved each one.

## What this doesn't prove

- It doesn't show what I read. I review the tests in detail. For the rest, a second AI session reads each diff and gives me a summary before I approve. The record shows who approved each change, when, and on which commit. The offer on `/how-this-was-built` covers the rest: pick any file and I'll walk you through it.
- This page is about the agent that writes the code. The second AI session that reads each diff runs on my workstation, outside this machine. Nothing on this page limits what that session can reach.
- All of it rests on KVM, QEMU, and the Linux kernel holding. A bug in one of them could let root in the VM out.
- The second half of the check is the VM reporting on itself. It was run on a fresh VM, before the agent had worked in it. An agent with root in its own VM could make that half say anything.
- For the filter, the first half reads libvirt's record, not the kernel's tables. Reading those needs root. If something on the workstation wiped them, the record would still say the filter is bound. The second half is the test that would notice.
- Nothing watches between checks. The scripts look at the port rule and the filter each time I connect and each time the check runs.
- The check tells the VM which addresses to try, so the VM learns them.
- The VM's traffic leaves through my home connection. A service that trusts my home address alone would trust the VM too. And whatever my home connection serves to the whole internet, the VM can reach the way any stranger can.
- The filter holds my home connection's public address as it was at the last build. If my provider changes it, the check fails until I run the build again.
- A page from the VM that I open in a browser runs on my workstation. Its scripts can ask the browser to send requests to local addresses, as any web page can. A separate profile keeps it away from my logins, not from my network.
- The Claude token is mine. The agent can use up my usage with it. And the agent can copy its own SSH key or tokens anywhere it likes.
- The isolation runs one way. I own the workstation, so I can reach into the VM. The design gives the VM no way to reach out and act as me.
- The check on this page is mine, run on my machine. A visitor can't rerun it. What a visitor can check is on GitHub: who opened each pull request and who approved it.
