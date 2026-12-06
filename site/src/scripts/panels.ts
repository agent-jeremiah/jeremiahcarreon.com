// The Logs and Deploy tabs follow the run, as the code view does. The
// player marks the step, the trouble, and the part of the code on the
// stage. Logs shows the run on screen and lights the beat's rows. Deploy
// lights the parts the beat uses.
import { LIGHTS } from "../lib/deploy-plan";

function follow(root: HTMLElement): void {
  const logs = root.querySelector<HTMLElement>('[data-panel="logs"]');
  const deploy = root.querySelector<HTMLElement>('[data-panel="deploy"]');
  if (logs === null && deploy === null) return;

  const update = () => {
    const step = root.dataset.step ?? "";
    const code = root.dataset.code ?? step;
    const run = root.dataset.trouble ?? "main";

    if (logs !== null) {
      const body = logs.querySelector<HTMLElement>("[data-log-body]");
      let first: HTMLElement | undefined;
      for (const list of logs.querySelectorAll<HTMLElement>("[data-log-run]")) {
        const shown = list.dataset.logRun === run;
        list.hidden = !shown;
        const lines = [
          ...list.querySelectorAll<HTMLElement>("[data-log-line]"),
        ];
        // The beat's own mark, or the step's when no row has the mark. A
        // trouble's own mark, with no row of its name, is where its run
        // ends: from its last watch row on, when it has one.
        const named = lines.some((one) => one.dataset.step === code);
        const lastWatch = lines.findLastIndex(
          (one) => one.dataset.step === "watch",
        );
        const ending = !named && code === run && lastWatch >= 0;
        lines.forEach((line, index) => {
          const on =
            shown &&
            (ending
              ? index >= lastWatch
              : line.dataset.step === (named ? code : step));
          line.classList.toggle("lit", on);
          if (on && first === undefined) first = line;
        });
      }
      if (body !== null && first !== undefined && !logs.hidden) {
        body.scrollTop =
          first.offsetTop - body.offsetTop - body.clientHeight / 3;
      }
    }

    if (deploy !== null) {
      const using =
        (Object.hasOwn(LIGHTS, code) ? LIGHTS[code] : undefined) ??
        (Object.hasOwn(LIGHTS, step) ? LIGHTS[step] : undefined) ??
        [];
      for (const part of deploy.querySelectorAll<SVGElement>(
        "[data-deploy-part]",
      )) {
        part.classList.toggle(
          "lit",
          using.includes(part.dataset.deployPart ?? ""),
        );
      }
    }
  };

  new MutationObserver(update).observe(root, {
    attributes: true,
    attributeFilter: ["data-step", "data-code", "data-trouble", "data-view"],
  });
  update();
}

for (const root of document.querySelectorAll<HTMLElement>(
  "[data-stage][data-stage-job]",
)) {
  follow(root);
}
