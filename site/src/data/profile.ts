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
  // The owner's own words, given on 4 December 2026 for the short version.
  // The last four are worded only from his resume.
  topSkills: [
    "0-to-1 deployments.",
    "Working with non-technical staff to develop solutions that make their work more efficient.",
    "Top languages: PHP, TypeScript, Python, and SQL.",
    "Zero-downtime migrations of legacy systems.",
    "Integrations that move money, such as payments, accounting sync, and an API with idempotent writes.",
    "Production AI agents with human review.",
    "Sole engineer with full ownership, on-call included.",
  ],
  email: "me@jeremiahcarreon.com",
  summary:
    "I specialize in systems where mistakes cost real money. I build idempotent integrations, ledgers that never rewrite history, permissions enforced by the platform rather than the prompt, and AI that earns autonomy through measurement and human review.",
  repo: "https://github.com/jeremiahcarreon/jeremiahcarreon.com",
  github: "https://github.com/jeremiahcarreon",
  // The GitHub account the AI coding agent works under.
  agent: "agent-jeremiah",
  linkedin: "https://www.linkedin.com/in/jeremiah-carreon",
} as const;
