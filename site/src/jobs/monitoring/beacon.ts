// Where the big beacon is pinned, wide and on a tall screen, and where its
// lamp is, which the alert's bolts start from. For the build only. The
// lamp is at 31, 34 in its own drawing. The big one is half again as big
// as the shared beacon wide, and more on a phone, where the screen is
// small. The shared one is pinned at tl:24,12 and tl:20,12,1.4.

export const BIG_BEACON = {
  wide: "tl:24,12,1.5",
  tall: "tl:16,10,1.8",
  lamp: { wide: "tl:70.5,63", tall: "tl:71.8,71.2" },
} as const;
