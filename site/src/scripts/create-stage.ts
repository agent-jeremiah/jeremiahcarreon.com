// The stage on /create: it draws a script the server has checked, and
// plays it with the same player as every job. This file loads only once
// the chat sends its first script, so the page starts small.
//
// Each kit object was drawn once at build time, into a <template>, with
// marks where its station, its label, and its words go. The shared kit's
// wait in the page. A job folder's come from /create/kit/<id>, fetched the
// first time a script names that kit, with its look. Here each station's
// drawing is put where layout() stands it, and each mark is filled in as
// text. Then the script is compiled with the folder's verbs, objects, and
// kinds, loaded the way kit-stage.ts loads them, and the player starts on
// a fresh copy of the stage, so no listener is bound twice.
//
// When a new script comes, the stations that keep their id and object
// slide from where they stood to their new place, and a new one arrives.
// Every move goes through the browser's animation interface, since the
// page's policy allows no style written into it.

import { KIT, type KitObject } from "../kit/kit";
import {
  compile,
  layout,
  type CastMember,
  type KitJob,
  type Script,
} from "../kit/script";
import {
  bornFor,
  cableFor,
  movesFor,
  plateFor,
  shiftFor,
  type Standing,
} from "../lib/create-place";
import { fillMarks, hasMark, VALUES, type Filling } from "../lib/create-tokens";
import { startStage, type StageStep } from "./stage-player";

const FOLDERS = import.meta.glob<KitJob>("../jobs/*/job.ts", {
  import: "default",
});

const SVG = "http://www.w3.org/2000/svg";
const EASE = "cubic-bezier(0.65, 0, 0.35, 1)";
const SLIDE = 700;

const holderNow = () =>
  document.querySelector<HTMLElement>("[data-create-stage]");

// The stage as the page first drew it, before any player started on it.
// Each script gets a fresh copy of this.
const firstHolder = holderNow();
const pristine = firstHolder?.cloneNode(true);
const shared = document.querySelector("[data-create-kit]");

/** A kit's drawings, and, for a folder, its job with its verbs. */
interface Kit {
  drawings: ParentNode;
  job?: KitJob;
}
const kits = new Map<string, Promise<Kit>>();

/** Adds a folder's look to the page, once, and waits for it. */
async function addLook(from: Document): Promise<void> {
  const loads: Promise<unknown>[] = [];
  for (const link of from.querySelectorAll('link[rel="stylesheet"]')) {
    const href = link.getAttribute("href");
    if (href === null) continue;
    const have = [
      ...document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]'),
    ].some((one) => one.getAttribute("href") === href);
    if (have) continue;
    const own = document.createElement("link");
    own.rel = "stylesheet";
    own.href = href;
    loads.push(
      new Promise((resolve) => {
        own.addEventListener("load", resolve);
        own.addEventListener("error", resolve);
      }),
    );
    document.head.append(own);
  }
  await Promise.all(loads);
}

/** A job folder's kit: its drawings, fetched once, and its job.ts. */
function folderKit(id: string): Promise<Kit> {
  const known = kits.get(id);
  if (known !== undefined) return known;
  const path = `../jobs/${id}/job.ts`;
  if (!/^[a-z][a-z0-9-]*$/.test(id) || !Object.hasOwn(FOLDERS, path)) {
    return Promise.reject(new Error(`No kit ${id}.`));
  }
  const loading = Promise.all([
    FOLDERS[path](),
    fetch(`/create/kit/${id}`).then(async (response) => {
      if (!response.ok) throw new Error(`No drawings for ${id}.`);
      const page = new DOMParser().parseFromString(
        await response.text(),
        "text/html",
      );
      const found = page.querySelector(`[data-create-kit="${id}"]`);
      if (found === null) throw new Error(`No drawings for ${id}.`);
      await addLook(page);
      return document.importNode(found, true);
    }),
  ]).then(([job, drawings]) => ({ job, drawings }));
  loading.catch(() => kits.delete(id));
  kits.set(id, loading);
  return loading;
}

const templateIn = (
  root: ParentNode | null | undefined,
  selector: string,
): HTMLTemplateElement | undefined => {
  const found = root?.querySelector(selector);
  return found instanceof HTMLTemplateElement ? found : undefined;
};

/** A template's drawing, in a group of its own, or none if it draws nothing. */
function drawingOf(template: HTMLTemplateElement): SVGGElement | undefined {
  const svg = template.content.querySelector("svg");
  if (svg === null || svg.children.length === 0) return undefined;
  const group = document.createElementNS(SVG, "g");
  for (const child of svg.childNodes) {
    group.append(document.importNode(child, true));
  }
  return group;
}

/** Fills each mark in a drawing with the script's words, as text. */
function fill(group: Element, filling: Filling): void {
  const walker = document.createTreeWalker(group, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
    const text = node.nodeValue ?? "";
    if (hasMark(text)) node.nodeValue = fillMarks(text, filling);
  }
  for (const element of group.querySelectorAll("*")) {
    for (const attribute of [...element.attributes]) {
      if (hasMark(attribute.value)) {
        element.setAttribute(
          attribute.name,
          fillMarks(attribute.value, filling),
        );
      }
    }
  }
  // A drawing made for one script's station answers to this one's.
  for (const station of group.querySelectorAll("[data-station]")) {
    station.setAttribute("data-station", filling.station);
    // The button's own name. A copy over the job, hidden from a screen
    // reader, keeps none.
    if (station.hasAttribute("aria-label")) {
      station.setAttribute("aria-label", `${filling.label}: go to its step`);
    }
  }
  // The plate under a station is as wide as its label.
  for (const plate of group.querySelectorAll(".nameplate rect.plate")) {
    const x = Number(plate.getAttribute("x") ?? "0");
    const width = Number(plate.getAttribute("width") ?? "0");
    const fitted = plateFor(filling.label, x + width / 2);
    plate.setAttribute("x", String(fitted.x));
    plate.setAttribute("width", String(fitted.width));
  }
  // A chip and a blank for each value the script has, and no more.
  for (let at = filling.values.length; at < VALUES.length; at += 1) {
    for (const part of group.querySelectorAll(
      `[data-part="chip${String(at + 1)}"], [data-part="blank${String(at + 1)}"]`,
    )) {
      part.remove();
    }
  }
}

/** A group moved to a place, by its transform attribute. */
function placed(group: SVGGElement, dx: number, dy = 0): SVGGElement {
  group.setAttribute("transform", `translate(${String(dx)} ${String(dy)})`);
  return group;
}

const strings = (value: unknown): string[] =>
  Array.isArray(value)
    ? value.filter((one): one is string => typeof one === "string")
    : [];

// Where each station stood on the stage last time, and how many scripts
// have been drawn.
let standing: Standing[] = [];
let drawn = 0;

/** Draws a checked script on a fresh stage, and plays it. */
export async function drawScript(
  script: Record<string, unknown>,
): Promise<void> {
  if (!(pristine instanceof HTMLElement)) return;
  const kitName = typeof script.kit === "string" ? script.kit : undefined;
  const folder = kitName === undefined ? undefined : await folderKit(kitName);
  const job = folder?.job;
  const objects: Record<string, KitObject> = { ...KIT, ...job?.objects };

  const played: Record<string, unknown> = { ...script };
  delete played.kit;
  const visitor = played as unknown as Script;
  const scene = compile(visitor, {
    visitor: true,
    ...(job?.verbs === undefined ? {} : { verbs: job.verbs }),
    ...(job?.objects === undefined ? {} : { objects: job.objects }),
    ...(job?.kinds === undefined ? {} : { kinds: job.kinds }),
  });
  const cast: CastMember[] = visitor.cast;
  const places = layout(cast, objects);
  const words: Record<string, string> = { ...visitor.words };
  const values = strings(visitor.values);
  const alert = strings(visitor.alert);
  const steps: StageStep[] = visitor.beats.map((beat) => ({
    id: beat.id,
    title: beat.title,
    caption: beat.caption,
  }));

  // A fresh stage, with this script's steps and troubles.
  const fresh = pristine.cloneNode(true);
  if (!(fresh instanceof HTMLElement)) return;
  for (const gone of fresh.querySelectorAll(
    '[data-rest], noscript, [data-action="copy-link"], [data-present-tools], [data-keys]',
  )) {
    gone.remove();
  }
  const dot = fresh.querySelector("[data-dot]");
  if (dot !== null) {
    for (const [at, step] of steps.entries()) {
      const one = dot.cloneNode(true);
      if (!(one instanceof Element)) continue;
      one.setAttribute("aria-label", `Step ${String(at + 1)}: ${step.caption}`);
      dot.before(one);
    }
    dot.remove();
  }
  fresh
    .querySelector("[data-timeline]")
    ?.setAttribute("max", String(Math.max(steps.length - 1, 0)));
  const caption = fresh.querySelector("[data-caption]");
  if (caption !== null) caption.textContent = steps[0]?.caption ?? "";
  const troubles = visitor.troubles ?? [];
  const model = fresh.querySelector("[data-trouble]");
  if (troubles.length === 0 || model === null) {
    for (const gone of fresh.querySelectorAll(
      '[data-tray], [data-action="break"]',
    )) {
      gone.remove();
    }
  } else {
    for (const trouble of troubles) {
      const one = model.cloneNode(true);
      if (!(one instanceof Element)) continue;
      one.setAttribute("data-trouble", trouble.id);
      one.textContent = trouble.label;
      model.before(one);
    }
    model.remove();
  }

  // The drawing: the cable, each station, the job, the beacon, the alert.
  const svg = fresh.querySelector("[data-shots]");
  const names = cast.map((one) => one.label.toLowerCase()).join(", ");
  svg?.setAttribute(
    "aria-label",
    `The machine: ${names}. Each is a button that goes to its step.`,
  );
  const cable = cableFor(places);
  const cableGroup = fresh.querySelector("[data-cable]");
  if (cableGroup !== null) {
    const path = (className: string, end: number) => {
      const one = document.createElementNS(SVG, "path");
      one.setAttribute("class", className);
      one.setAttribute("d", `M${String(cable.start)} 680 H${String(end)}`);
      return one;
    };
    const lit = path("cable-lit", cable.lit);
    lit.setAttribute("data-part", "cable-lit");
    cableGroup.append(path("cable", cable.end), lit);
    for (const [at, x] of cable.dots.entries()) {
      const dotOnCable = document.createElementNS(SVG, "circle");
      dotOnCable.setAttribute("class", `cable-dot d${String(at % 8)}`);
      dotOnCable.setAttribute("cx", String(x));
      dotOnCable.setAttribute("cy", "680");
      dotOnCable.setAttribute("r", "4");
      cableGroup.append(dotOnCable);
    }
  }

  const ownTemplate = (selector: string) =>
    templateIn(folder?.drawings, selector) ?? templateIn(shared, selector);
  const base = fresh.querySelector('[data-cast="base"]');
  const over = fresh.querySelector('[data-cast="over"]');
  const moves = movesFor(standing, places);
  const groups = new Map<string, SVGGElement[]>();
  for (const [at, place] of places.entries()) {
    const member = cast[at];
    const filling: Filling = {
      label: member.label,
      station: member.id,
      words,
      values,
      alert,
    };
    const baseTemplate = ownTemplate(
      `template[data-object="${place.object}"][data-layer="base"]`,
    );
    const drawing =
      baseTemplate === undefined ? undefined : drawingOf(baseTemplate);
    if (drawing === undefined) {
      throw new Error(`No drawing of ${place.object}.`);
    }
    fill(drawing, filling);
    drawing.setAttribute("data-place", place.id);
    base?.append(placed(drawing, place.x));
    const both = [drawing];
    const overTemplate = ownTemplate(
      `template[data-object="${place.object}"][data-layer="over"]`,
    );
    const top =
      overTemplate === undefined ? undefined : drawingOf(overTemplate);
    if (top !== undefined) {
      fill(top, filling);
      top.setAttribute("data-over", place.id);
      over?.append(placed(top, place.x));
      both.push(top);
    }
    groups.set(place.id, both);
  }

  // The job: in the folder's own kind, drawn by the folder, or a sheet.
  const kind = typeof visitor.job === "string" ? visitor.job : "sheet";
  const ownKind = job?.kinds !== undefined && Object.hasOwn(job.kinds, kind);
  const jobTemplate = ownKind
    ? templateIn(folder?.drawings, "template[data-job]")
    : templateIn(shared, 'template[data-job="shared"]');
  const jobDrawing =
    jobTemplate === undefined ? undefined : drawingOf(jobTemplate);
  if (jobTemplate !== undefined && jobDrawing !== undefined) {
    fill(jobDrawing, { label: "", station: "", words, values, alert });
    const shift = shiftFor(bornFor(places, objects), {
      x: Number(jobTemplate.dataset.bornX ?? "0"),
      y: Number(jobTemplate.dataset.bornY ?? "0"),
    });
    fresh
      .querySelector("[data-job]")
      ?.append(placed(jobDrawing, shift.dx, shift.dy));
  }
  const beacon = ownTemplate("template[data-beacon]");
  const beaconDrawing = beacon === undefined ? undefined : drawingOf(beacon);
  if (beaconDrawing !== undefined) {
    fresh.querySelector("[data-beacon]")?.append(beaconDrawing);
  }
  if (alert.length > 0) {
    const alertTemplate = ownTemplate("template[data-alert]");
    const alertDrawing =
      alertTemplate === undefined ? undefined : drawingOf(alertTemplate);
    if (alertDrawing !== undefined) {
      fill(alertDrawing, { label: "", station: "", words, values, alert });
      fresh.querySelector("[data-alert]")?.append(alertDrawing);
    }
  }

  // The old stage stops, and the fresh one takes its place.
  const old = holderNow();
  if (old === null) return;
  if (old.classList.contains("playing")) {
    old.querySelector<HTMLButtonElement>('[data-action="play"]')?.click();
  }
  const first = drawn === 0;
  fresh.classList.toggle("redrawn", !first);
  old.replaceWith(fresh);
  drawn += 1;
  standing = places.map(({ id, object, x }) => ({ id, object, x }));

  // Stations that stayed slide from where they stood. A new one arrives.
  // The first script's cast is simply there, under the title card.
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!first) {
    for (const move of moves) {
      for (const group of groups.get(move.id) ?? []) {
        if (move.from === undefined) {
          group.animate(
            [
              {
                transform: `translate(${String(move.to)}px, -140px)`,
                opacity: 0,
              },
              { transform: `translate(${String(move.to)}px, 0px)`, opacity: 1 },
            ],
            {
              duration: reduce ? 0 : SLIDE,
              delay: reduce ? 0 : 250,
              easing: "ease-out",
              fill: "backwards",
            },
          );
        } else if (move.from !== move.to) {
          group.animate(
            [
              { transform: `translate(${String(move.from)}px, 0px)` },
              { transform: `translate(${String(move.to)}px, 0px)` },
            ],
            { duration: reduce ? 0 : SLIDE, easing: EASE },
          );
        }
      }
    }
  }

  startStage(fresh, scene, steps, {
    end: visitor.end ?? "Done. This is a preview with made-up data.",
    ...(visitor.ways === undefined ? {} : { sendTape: visitor.ways }),
  });
  // The first reply always plays. A later one shows its change in the
  // wide shot, and Play runs it.
  if (first) {
    fresh.querySelector<HTMLButtonElement>('[data-action="play"]')?.click();
  }
}
