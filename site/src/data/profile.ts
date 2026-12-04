// The facts the home page shows. Each one comes from the planning
// decisions in docs/BRIEF.md. Resume facts live in the resume data file.

export const profile = {
  firstName: "Jeremiah",
  lastName: "Carreon",
  location: "Southern California. Pacific time. Remote.",
  roles: [
    "Senior full-stack engineer",
    "Forward deployed engineer",
    "AI or solutions engineer",
  ],
  terms: "Full time or contract.",
  description:
    "Senior full-stack engineer, forward deployed engineer, and AI or solutions engineer. Remote, Pacific time, full time or contract.",
  email: "me@jeremiahcarreon.com",
  summary:
    "I specialize in systems where mistakes cost real money. I build idempotent integrations, ledgers that never rewrite history, permissions enforced by the platform rather than the prompt, and AI that earns autonomy through measurement and human review.",
  repo: "https://github.com/jeremiahcarreon/jeremiahcarreon.com",
  github: "https://github.com/jeremiahcarreon",
  linkedin: "https://www.linkedin.com/in/jeremiah-carreon",
} as const;
