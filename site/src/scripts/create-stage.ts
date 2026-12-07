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
// The camera goes to the station that changed, and a caption says what
// changed. Two seconds later the wide shot comes back, with Play. In the
// wide shot every name is grown until it can be read. On a phone the wide
// shot opens on the station that changed, and slides under a finger.
// Every move goes through the browser's animation interface, since the
// page's policy allows no style written into it.

import { FLOOR } from "../kit/draw";
import { KIT, type KitObject } from "../kit/kit";
import {
  compile,
  layout,
  type CastMember,
  type KitJob,
  type Place,
  type Script,
} from "../kit/script";
import type { Change } from "../lib/stage";
import {
  changeCaption,
  changeOf,
  panned,
  plateGrowth,
} from "../lib/create-change";
import {
  bornFor,
  cableFor,
  movesFor,
  plateFor,
  shiftFor,
  type Standing,
} from "../lib/create-place";
import { rulesOf } from "../lib/create-chat";
import { fillMarks, hasMark, VALUES, type Filling } from "../lib/create-tokens";
import { startStage, type StageHandle, type StageStep } from "./stage-player";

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
  // A plate is as wide as its own words: the station's label, or a word of
  // its own, like the way out's Mail, Fax, and Email (direction/20, H).
  for (const plate of group.querySelectorAll(".nameplate rect.plate")) {
    const x = Number(plate.getAttribute("x") ?? "0");
    const width = Number(plate.getAttribute("width") ?? "0");
    const own = plate.parentElement?.querySelector(".name")?.textContent;
    const words = own?.trim() ?? "";
    const fitted = plateFor(
      words === "" ? filling.label : words,
      x + width / 2,
    );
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

// Where each station stood on the stage last time, the script it was, and
// how many scripts have been drawn.
let standing: Standing[] = [];
let before: Record<string, unknown> | null = null;
let drawn = 0;
// The change on show on the stage now, and how to stop it.
let showing: (() => void) | undefined;

/**
 * Draws a checked script on a fresh stage, and plays it. Said is the
 * chat's reply as it stood when the script came.
 */
/** What the page hears while an answer plays on the stage. */
export interface DrawWatch {
  caption: (text: string) => void;
  ended: () => void;
}

// The reel of built-in troubles, for the stage on show (direction/21),
// and how to end it at once.
let reelOn:
  | ((ids: readonly string[], total: number, ended: () => void) => void)
  | undefined;
let reelOff: (() => void) | undefined;

/**
 * Plays a short reel of built-in troubles, about three seconds each, then
 * the wide shot. Only troubles the drawn script holds play. Ended is
 * called once, however the reel ends: by itself, by Skip, or cut short.
 */
export function playReel(
  ids: readonly string[],
  total: number,
  ended: () => void = () => undefined,
): void {
  if (reelOn === undefined) ended();
  else reelOn(ids, total, ended);
}

/** Ends the reel at once, for Skip (direction/24, fix 1). */
export function skipReel(): void {
  reelOff?.();
}

export async function drawScript(
  script: Record<string, unknown>,
  said = "",
  told = "",
  answered?: string,
  watch?: DrawWatch,
): Promise<void> {
  if (!(pristine instanceof HTMLElement)) return;
  const kitName = typeof script.kit === "string" ? script.kit : undefined;
  const folder = kitName === undefined ? undefined : await folderKit(kitName);
  const job = folder?.job;
  const objects: Record<string, KitObject> = { ...KIT, ...job?.objects };

  const played: Record<string, unknown> = { ...script };
  delete played.kit;
  // Slice 3a-2: each rule plays as a trouble does, from its step, named
  // rule- and its id, so "Your rules" can play it. Break it shows only the
  // script's own troubles.
  delete played.rules;
  const ruled = rulesOf(script);
  const real = Array.isArray(script.troubles) ? script.troubles.length : 0;
  if (ruled.length > 0) {
    const rules = (script.rules as Record<string, unknown>[]).filter((one) =>
      ruled.some((row) => row.id === one.id),
    );
    played.troubles = [
      ...(Array.isArray(script.troubles) ? (script.troubles as unknown[]) : []),
      ...rules.map((one) => ({
        id: `rule-${String(one.id)}`,
        label: one.when,
        from: one.from,
        ...(one.goOn === undefined ? {} : { goOn: one.goOn }),
        beats: one.beats,
      })),
    ];
  }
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
  // Rules are not troubles: with none of the script's own, no Break it.
  if (real === 0) {
    for (const gone of fresh.querySelectorAll('[data-action="break"]')) {
      gone.remove();
    }
  }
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
    // The way out draws only the ways the script sends by, if it names any.
    const said = Object.keys(visitor.ways ?? {});
    if (said.length > 0) {
      for (const way of drawing.querySelectorAll<SVGElement>(
        ".way[data-send]",
      )) {
        if (!said.includes(way.dataset.send ?? "")) way.remove();
      }
    }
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

  // The end's wide shot frames the cast as the wide shot at rest does,
  // with room at both ends, higher up, over the end card's buttons.
  const ends = endShot(places);
  const end = (scene.end ?? []).map((frame) =>
    Object.hasOwn(frame.pose, CAMERA)
      ? { ...frame, pose: { ...frame.pose, [CAMERA]: ends } }
      : frame,
  );
  // Direction/20, fix D: a trouble starts one step before it goes wrong,
  // and when it stops the run, the camera pulls back over all it touched.
  const stopShot = (id: string): Change | undefined => {
    const chosen = (visitor.troubles ?? []).find((one) => one.id === id);
    if (chosen === undefined) return undefined;
    // On a phone the last close shot stays, as at a run's end there, so
    // the names are as big as they were (direction/23, fix 2).
    if (window.matchMedia("(max-width: 860px)").matches) return undefined;
    const touched = new Set(chosen.beats.flatMap((one) => [one.at, one.from]));
    if (!places.some((one) => touched.has(one.id))) return ends;
    // The shot is the scene's own shape, so what is in it is what shows
    // (direction/23, fixes 2 and 5).
    const box = fresh.querySelector("[data-scene]")?.getBoundingClientRect();
    const shape =
      box === undefined || box.width === 0 ? 0.45 : box.height / box.width;
    return troubleShot(
      places.map((place, at) => ({
        ...place,
        label: cast[at]?.label ?? "",
        height: objects[place.object].height ?? 300,
        touched: touched.has(place.id),
      })),
      shape,
      TROUBLE_WIDTH,
    );
  };
  const handle = startStage(fresh, { ...scene, end }, steps, {
    troubleLead: 1,
    stopShot,
    // On a phone a run opens on its first close shot (direction/24, fix 2).
    closeFirst: () => window.matchMedia("(max-width: 860px)").matches,
    end: visitor.end ?? "Done. This is a preview with made-up data.",
    ...(visitor.ways === undefined ? {} : { sendTape: visitor.ways }),
  });
  const change = first ? undefined : changeOf(before, script);
  before = script;
  showing?.();
  // An answer just given plays its trouble: the trouble, then the answer,
  // in the caption once it stops.
  const answer = first
    ? undefined
    : (visitor.troubles ?? []).find((one) => one.id === answered);
  const captions = [answer?.beats[0]?.caption, answer?.beats.at(-1)?.caption];
  const reelCaption = new Map(
    (visitor.troubles ?? []).map((one) => [
      one.id,
      [...new Set([one.beats[0]?.caption, one.beats.at(-1)?.caption])]
        .filter((words) => words !== undefined && words !== "")
        .join(" "),
    ]),
  );
  showing = showChange(fresh, handle, {
    first,
    places,
    end: ends,
    focus: places.find(
      (one) => one.id === (answer?.beats[0]?.at ?? change?.id),
    ),
    caption: first ? "" : changeCaption(said, change, told),
    ...(watch === undefined ? {} : { watch }),
    reelCaption,
    ...(answer === undefined
      ? {}
      : {
          answer: {
            trouble: answer.id,
            caption: [...new Set(captions)]
              .filter((one) => one !== undefined && one !== "")
              .join(" "),
          },
        }),
  });
  // The first reply always plays. A later one shows its change, then the
  // wide shot, and Play runs it.
  if (first) {
    fresh.querySelector<HTMLButtonElement>('[data-action="play"]')?.click();
  }
}

/**
 * Puts the stage back as the page opened, for Start over: the run stops,
 * any change on show ends, and the empty desk comes back.
 */
export function resetStage(): void {
  showing?.();
  showing = undefined;
  standing = [];
  before = null;
  drawn = 0;
  const old = holderNow();
  if (old === null || !(pristine instanceof HTMLElement)) return;
  if (old.classList.contains("playing")) {
    old.querySelector<HTMLButtonElement>('[data-action="play"]')?.click();
  }
  old.replaceWith(pristine.cloneNode(true));
}

const CAMERA = "camera";
/** A close shot of one station, as the engine frames one. */
const closeOn = (x: number): Change => ({ dx: x, dy: 405, s: 640, sx: 460 });
/** The middle of the cast and its names, top to bottom. */
const MIDDLE = 424;
/** How long the change holds before the wide shot comes back. */
const HOLD = 2000;
/** Each trouble in the reel of built-in ones takes about this long. */
const REEL = 3000;
/** On a phone, the wide shot is drawn at this many pixels a unit. */
const PHONE_SCALE = 15 / 33;
/** Room at either end of the cast, in the drawing's units. */
const EDGE = 60;
/** A press that moves further than this is a slide, not a click. */
const DRAG = 6;

/** The cast from end to end, with room for parts past a drawing's width. */
function castSpan(places: readonly Place[]): { left: number; right: number } {
  const last = places.at(-1);
  return {
    left: (places[0]?.left ?? 0) - EDGE,
    right: (last === undefined ? 0 : last.left + last.width) + EDGE,
  };
}

/** The wide shot at the end: the whole cast, over the end card. */
function endShot(places: readonly Place[]): Change {
  const cast = castSpan(places);
  return {
    dx: (cast.left + cast.right) / 2,
    dy: 505,
    s: cast.right - cast.left,
    sx: 300,
  };
}

/** At least this wide, a trouble's last shot is no tighter than a close one. */
const TROUBLE_WIDTH = 900;
/** Room around what a shot keeps whole, in the drawing's units. */
const ROOM = 30;

interface OnStage extends Place {
  label: string;
  height: number;
  touched: boolean;
}

/** What of a station must show: its figure about its middle, and its name. */
const FIGURE = 150;
function reach(one: OnStage): { left: number; right: number } {
  const plate = plateFor(one.label, one.x);
  return {
    left: Math.min(one.x - FIGURE, plate.x),
    right: Math.max(one.x + FIGURE, plate.x + plate.width),
  };
}

/**
 * A trouble's last shot: the stations it touched, names and all, at the
 * scene's own shape, so the shot is what shows. It is as narrow as reading
 * and the height allow. Its edges fall between stations, so every name is
 * whole or out (direction/23, fix 5). It grows only if no place fits.
 */
function troubleShot(
  standing: readonly OnStage[],
  shape: number,
  least: number,
): Change {
  // Stations stand edge to edge, so an edge falls between their names.
  const all = standing.map((one) => {
    const plate = plateFor(one.label, one.x);
    return { left: plate.x, right: plate.x + plate.width };
  });
  const touched = standing.filter((one) => one.touched).map(reach);
  const first = Math.min(...touched.map((one) => one.left)) - ROOM;
  const last = Math.max(...touched.map((one) => one.right)) + ROOM;
  const tallest = Math.max(
    ...standing.filter((one) => one.touched).map((one) => one.height),
  );
  // Top to bottom: the tallest station touched, down past the names.
  const bottom = FLOOR + 60;
  const high = bottom - (FLOOR - tallest - ROOM);
  const middle = (first + last) / 2;
  const fits = (left: number, right: number) =>
    left <= first &&
    right >= last &&
    all.every(
      (one) =>
        (one.left >= left && one.right <= right) ||
        one.right <= left ||
        one.left >= right,
    );
  const start = Math.max(least, high / shape, last - first);
  const widest =
    Math.max(...all.map((one) => one.right)) -
    Math.min(...all.map((one) => one.left)) +
    2 * ROOM;
  for (let width = start; width <= widest * 1.5; width *= 1.1) {
    // Each place an edge could fall: at the middle, or in a gap.
    const lefts = [
      middle - width / 2,
      ...all.flatMap((one) => [one.right + 1, one.left - 1 - width]),
      ...all.flatMap((one) => [one.left - 1, one.right + 1 - width]),
    ];
    const best = lefts
      .filter((left) => fits(left, left + width))
      .sort(
        (a, b) =>
          Math.abs(a + width / 2 - middle) - Math.abs(b + width / 2 - middle),
      )
      .at(0);
    if (best !== undefined) {
      const tall = width * shape;
      return {
        dx: best + width / 2,
        dy: bottom - tall / 2,
        s: width,
        sx: tall,
      };
    }
  }
  const width = Math.max(start, widest);
  const tall = width * shape;
  return { dx: middle, dy: bottom - tall / 2, s: width, sx: tall };
}

interface Showing {
  first: boolean;
  places: readonly Place[];
  end: Change;
  focus: Place | undefined;
  caption: string;
  /** An answer just given: its trouble plays, and then this caption shows. */
  answer?: { trouble: string; caption: string };
  /** Hears each caption while the answer plays, and when it ends. */
  watch?: DrawWatch;
  /** Each trouble's caption for the reel: its first beat and its last. */
  reelCaption?: ReadonlyMap<string, string>;
}

/**
 * The change, shown: the camera goes to it while it arrives, the caption
 * says what changed, and after the hold the wide shot comes back. Then
 * the names grow in the wide shots, and on a phone a finger slides the
 * shot. Returns how to stop it all, for the next script.
 */
function showChange(
  root: HTMLElement,
  handle: StageHandle,
  show: Showing,
): () => void {
  // Read again when the window changes size (direction/32).
  const phoneWide = window.matchMedia("(max-width: 860px)");
  let phone = phoneWide.matches;
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const sceneBox = root.querySelector<HTMLElement>("[data-scene]");
  const caption = root.querySelector("[data-caption]");
  const cast = castSpan(show.places);
  // The wide shot at rest: the whole cast, in the middle top to bottom.
  const wide: Change = {
    dx: (cast.left + cast.right) / 2,
    dy: MIDDLE,
    s: cast.right - cast.left,
    sx: 480,
  };
  /** Pixels a unit, for a shot on the scene as it is now. */
  const scaleOf = (shot: Change) => {
    const box = sceneBox?.getBoundingClientRect();
    if (box === undefined || box.width === 0) return 1;
    return Math.min(box.width / (shot.s ?? 1), box.height / (shot.sx ?? 1));
  };

  // The names, grown in a wide shot until they can be read.
  let grown: Animation[] = [];
  const shrink = () => {
    for (const one of grown) one.cancel();
    grown = [];
  };
  const grow = (shot: Change) => {
    shrink();
    const size = plateGrowth(scaleOf(shot), phone ? 1 : 0.667);
    for (const plate of root.querySelectorAll("[data-cast] .nameplate")) {
      grown.push(
        plate.animate([{ transform: `scale(${String(size)})` }], {
          duration: 0,
          fill: "forwards",
        }),
      );
    }
  };

  // The phone's wide shot: a strip at a size that reads, that a finger
  // slides sideways.
  let strip: Change | undefined;
  const stripAt = (x: number): Change => {
    const box = sceneBox?.getBoundingClientRect();
    const s = (box?.width ?? 340) / PHONE_SCALE;
    const sx = (box?.height ?? 250) / PHONE_SCALE;
    return { dx: panned(x, 0, PHONE_SCALE, s, cast), dy: MIDDLE, s, sx };
  };

  let wideNow = show.first;
  let timer: number | undefined;
  const sync = () => {
    // A run that starts, by Play or by a trouble from Break it, ends the
    // change on show. The wide shot must not cut in on it.
    // A class removed that is not there still writes the attribute, and
    // this would hear itself, so it checks first.
    if (
      !root.classList.contains("at-start") &&
      root.classList.contains("changing")
    ) {
      window.clearTimeout(timer);
      root.classList.remove("changing");
    }
    const resting =
      root.classList.contains("at-start") &&
      root.classList.contains("redrawn") &&
      wideNow;
    // A trouble that stopped the run ends on its own, closer shot, so its
    // names are not grown for the end's wide shot (direction/20, fix D).
    const ended =
      root.classList.contains("ended") && !root.classList.contains("stopped");
    if (ended && !phone) grow(show.end);
    else if (resting && !phone) grow(wide);
    else shrink();
    if (!resting) strip = undefined;
  };
  const watch = new MutationObserver(sync);
  watch.observe(root, { attributes: true, attributeFilter: ["class"] });

  const toWide = () => {
    root.classList.remove("changing");
    wideNow = true;
    if (phone) {
      strip = stripAt(show.focus?.x ?? show.places.at(0)?.x ?? 0);
      handle.shoot(strip, reduce ? 0 : 900);
    } else {
      handle.shoot(wide, reduce ? 0 : 900);
    }
    sync();
  };

  // The reel of built-in troubles, one after another, then the wide shot.
  let reelTimer: number | undefined;
  // How the reel on show ends, once: the page hears it.
  let reelEnded: (() => void) | undefined;
  const endReel = () => {
    window.clearTimeout(reelTimer);
    reelOff = undefined;
    const ended = reelEnded;
    reelEnded = undefined;
    ended?.();
  };
  reelOn = (ids, total, ended) => {
    endReel();
    reelEnded = ended;
    const queue = ids.filter((id) => show.reelCaption?.has(id) === true);
    const last = () => {
      toWide();
      if (caption !== null) {
        caption.textContent = `Built in: ${String(total)} with one safe answer. Each one plays in Your failure plan.`;
      }
      endReel();
    };
    // Skip: the stage stops where it is, and the reel's last shot comes.
    reelOff = () => {
      reelOff = undefined;
      window.clearTimeout(reelTimer);
      handle.stop();
      last();
    };
    const next = (at: number) => {
      const id = queue.at(at);
      if (id === undefined) {
        last();
        return;
      }
      handle.preview(
        id,
        (natural) => {
          // Cut short by a run, a jump, or Skip: the reel is over.
          if (!natural) {
            if (reelOff !== undefined) endReel();
            return;
          }
          if (caption !== null) {
            caption.textContent = `Built in: ${show.reelCaption?.get(id) ?? ""}`;
          }
          reelTimer = window.setTimeout(() => {
            next(at + 1);
          }, 700);
        },
        REEL,
      );
    };
    next(0);
  };

  const { answer } = show;
  if (answer !== undefined) {
    // Direction/20, fix B: the answer plays, then the wide shot, with the
    // trouble and the answer in the caption.
    // The page hears each caption as it plays, for a phone's bubble.
    const heard =
      caption === null || show.watch === undefined
        ? undefined
        : new MutationObserver(() => {
            show.watch?.caption(caption.textContent);
          });
    if (caption !== null) {
      heard?.observe(caption, {
        childList: true,
        characterData: true,
        subtree: true,
      });
    }
    handle.preview(answer.trouble, (natural) => {
      heard?.disconnect();
      if (natural) {
        toWide();
        if (caption !== null) caption.textContent = answer.caption;
      }
      show.watch?.ended();
    });
  } else {
    // Nothing plays, so nothing is waited for.
    show.watch?.ended();
  }
  if (answer === undefined && !show.first) {
    if (caption !== null && show.caption !== "") {
      caption.textContent = show.caption;
    }
    if (show.focus === undefined) {
      toWide();
    } else {
      root.classList.add("changing");
      handle.shoot(closeOn(show.focus.x), reduce ? 0 : 600);
      timer = window.setTimeout(toWide, (reduce ? 0 : 950) + HOLD);
    }
  }

  // A finger on the phone's wide shot slides it. A slide is never a swipe
  // to another step, and never a click on a station.
  let down: { x: number; middle: number } | undefined;
  let slid = false;
  const onDown = (event: PointerEvent) => {
    slid = false;
    down =
      strip === undefined
        ? undefined
        : { x: event.clientX, middle: strip.dx ?? 0 };
  };
  const onMove = (event: PointerEvent) => {
    if (down === undefined || strip === undefined) return;
    const moved = event.clientX - down.x;
    if (Math.abs(moved) > DRAG) slid = true;
    if (!slid) return;
    strip = {
      ...strip,
      dx: panned(down.middle, moved, PHONE_SCALE, strip.s ?? 1, cast),
    };
    handle.shoot(strip, 0);
  };
  const onUp = (event: PointerEvent) => {
    if (down !== undefined && slid) event.stopPropagation();
    down = undefined;
  };
  const onClick = (event: MouseEvent) => {
    if (!slid) return;
    slid = false;
    event.stopPropagation();
    event.preventDefault();
  };
  sceneBox?.addEventListener("pointerdown", onDown);
  sceneBox?.addEventListener("pointermove", onMove);
  root.addEventListener("pointerup", onUp, true);
  root.addEventListener("click", onClick, true);

  // Direction/32: when the window changes size, the stage fits the cast
  // again. A page drawn at a phone's width and widened kept the phone's
  // shot. At rest, the shot is made again for the size it is now, at once.
  let refitting = 0;
  const refit = () => {
    window.cancelAnimationFrame(refitting);
    refitting = window.requestAnimationFrame(() => {
      phone = phoneWide.matches;
      if (!wideNow || !root.classList.contains("at-start")) {
        sync();
        return;
      }
      if (phone) {
        strip = stripAt(show.focus?.x ?? show.places.at(0)?.x ?? 0);
        handle.shoot(strip, 0);
      } else {
        strip = undefined;
        handle.shoot(wide, 0);
      }
      sync();
    });
  };
  const resized = new ResizeObserver(refit);
  if (sceneBox !== null) resized.observe(sceneBox);

  return () => {
    window.clearTimeout(timer);
    window.cancelAnimationFrame(refitting);
    resized.disconnect();
    endReel();
    reelOn = undefined;
    watch.disconnect();
    shrink();
  };
}
