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
  Recorded replies, unless you ask for a live model. The page says which.
  Pick one of the three example chores under the box to play a recorded
  talk. The tool calls on the tape are real calls to the MCP server, and
  each drawing passed its check.

To talk to a live model
  CHAT_MODE=live ANTHROPIC_API_KEY=your-key node serve.mjs
  The key is read from the environment of that one command, and only
  from there. It is never read from a file in this folder, never written
  anywhere, and never printed. Put it in the command's environment only,
  for example from a file you keep outside this folder.
  The model is Sonnet 5.5. To use another, set CHAT_MODEL as well, such
  as CHAT_MODEL=claude-haiku-5-5. It prints which model it runs.
  With CHAT_MODE=live and no key, it says what is missing and plays the
  recorded replies.
  Each talk costs money on your API account.

What it keeps
  Nothing on disk. Its counter for the caps is in memory, and resets
  when you stop it. It logs that it started and where, and nothing a
  visitor sends.

To stop it
  Ctrl+C. It then prints how many calls it made to the model since it
  started, and what they cost, from the API's own token counts.

Open http://127.0.0.1:4400/create once it says it has started.
