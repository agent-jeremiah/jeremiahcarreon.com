// The robot's eyes follow the pointer, on the title card and on the About
// badge. On a phone there is no pointer to follow, so they look at the
// last tap and stay there. Each pair of eyes is a group marked data-gaze,
// with its reach, in the drawing's units, as the value. The move goes
// through the browser's animation interface, so nothing writes a style
// into the page. With reduced motion, the eyes stay still.

import { gazeAt } from "../lib/robot-face";

const eyes = [...document.querySelectorAll<SVGGElement>("[data-gaze]")];
const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

if (eyes.length > 0 && !still) {
  let point = { x: 0, y: 0 };
  let waiting = false;

  const look = () => {
    waiting = false;
    for (const pair of eyes) {
      const box = pair.getBoundingClientRect();
      if (box.width === 0) continue;
      const middle = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      const to = gazeAt(middle, point, Number(pair.dataset.gaze) || 3);
      pair.animate(
        [{ transform: `translate(${String(to.x)}px, ${String(to.y)}px)` }],
        { duration: 160, easing: "ease-out", fill: "forwards" },
      );
    }
  };

  const follow = (event: PointerEvent) => {
    point = { x: event.clientX, y: event.clientY };
    if (waiting) return;
    waiting = true;
    requestAnimationFrame(look);
  };

  // A finger that moves is scrolling, so a touch counts only where it lands.
  document.addEventListener(
    "pointermove",
    (event) => {
      if (event.pointerType !== "touch") follow(event);
    },
    { passive: true },
  );
  document.addEventListener("pointerdown", follow, { passive: true });
}
