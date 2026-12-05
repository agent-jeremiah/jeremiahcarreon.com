// The links in the bar at the top of every page, in order. A page gets a
// line here when it exists, and not before. A test asks for each one.

export const nav = [
  { href: "/resume", text: "Resume" },
  { href: "/verify", text: "Verify" },
  { href: "/how-this-was-built", text: "How this was built" },
] as const;
