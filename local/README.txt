jeremiahcarreon.com on one machine, built from commit {commit}

What it is
  The built site, the MCP server, and the chat behind /create, in one
  folder, run by one command with Node only.

What you need
  Node 22 or later. Nothing else.

What it installs
  Nothing. serve.mjs holds all of its code. It downloads nothing and
  writes no file.

The one command, in this folder
  node serve.mjs

What it runs
  One Node process, serve.mjs, which listens on 127.0.0.1 port 4400, or
  on PORT if you set it. Only this machine can reach it. It serves:
  - the site, from the folder site/, with the same headers as the live site
  - the chat, at /api/chat
  - the MCP server, at /mcp. Your own agent can use it there too.
  The chat reaches the MCP server over plain HTTP on 127.0.0.1, as a
  real MCP client.

What the chat answers with
  Recorded replies. The page says so. Pick one of the three example
  chores under the box to play a recorded talk. The tool calls on the tape
  are real calls to the MCP server, and each drawing passed its check.
  The live driver comes in slice 2. It will read the key from
  ANTHROPIC_API_KEY, with CHAT_MODE=live.

What it keeps
  Nothing on disk. Its counter for the caps is in memory, and resets
  when you stop it. It logs that it started and where, and nothing a
  visitor sends.

To stop it
  Ctrl+C.

Open http://127.0.0.1:4400/create once it says it has started.
