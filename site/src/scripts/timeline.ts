// The timeline's only motion. The line fills down to the middle of the
// screen as the reader scrolls, and each event below the first screen
// fades in once, as it comes into view. With reduced motion set, this
// does nothing, and the page shows everything as it was sent.
//
// Only events below the screen are hidden, and only by this script, so
// with no script nothing is hidden and nothing on screen ever blinks out.

const timeline = document.querySelector<HTMLElement>("[data-timeline]");
const fill = timeline?.querySelector<HTMLElement>("[data-fill]");
const still = matchMedia("(prefers-reduced-motion: reduce)").matches;

if (timeline && fill && !still) {
  let waiting = [...timeline.querySelectorAll<HTMLElement>("[data-event]")];
  waiting = waiting.filter((event) => {
    const below = event.getBoundingClientRect().top > innerHeight;
    if (below) event.classList.add("tl-waiting");
    return below;
  });

  let queued = false;
  const draw = () => {
    queued = false;
    const box = timeline.getBoundingClientRect();
    const reached = (innerHeight / 2 - box.top) / box.height;
    // Set through the style object, which the Content Security Policy
    // allows. The page itself is sent with no style in it.
    fill.style.transform = `scaleY(${String(Math.min(1, Math.max(0, reached)))})`;
    // An event shows once its top is a little way onto the screen. One
    // the reader scrolled past at speed shows too.
    waiting = waiting.filter((event) => {
      const inView = event.getBoundingClientRect().top < innerHeight * 0.92;
      if (inView) event.classList.replace("tl-waiting", "tl-seen");
      return !inView;
    });
  };
  const queue = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(draw);
  };

  timeline.classList.add("tl-moving");
  addEventListener("scroll", queue, { passive: true });
  addEventListener("resize", queue);
  draw();
}
