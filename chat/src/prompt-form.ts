// The two forms of the prompt for direction/27's experiments. The script's
// schema was more than half the prompt, and the jobs' kits more than a
// quarter. Each form is a setting, so the evals can run the prompt as it
// is, A, and A and B, on the same code.
//
// A. kits: "shared". The prompt holds the shared kit whole, and one line
//    for each job's kit. The model reads a job's kit with get_kit.
// B. schema: "short". A plain description of the script, with two worked
//    examples, in place of the full schema. The server's check still holds
//    every rule, and it says what is wrong.
//
// The server's get_scene_format is unchanged, so an outside agent gets the
// whole format as before. These forms are made from it, in the Worker.

/** How the prompt is made from the server's scene format. */
export interface PromptForm {
  kits: "all" | "shared";
  schema: "full" | "short";
}

/** B: the script, in plain words. The server's check holds every rule. */
export const SHORT_SCHEMA = [
  "A script is JSON. It says who is on stage and what happens, and the stage does the motion. The server's check holds every rule, and says what is wrong and where.",
  "",
  "Top level:",
  "- cast (required): 1 to 8 stations, left to right. Each is { id, object, label }. id is lower case letters, digits, and dashes, starting with a letter. object is a kit object, from the shared kit or the script's kit, and each object stands once. label is the words under it, at most 60 characters.",
  "- beats (required): 1 to 12 steps of the run, in order. Each has id, title (at most 60 characters), caption (one short sentence in the present tense, at most 120), verb, and at (a station's id).",
  "- kit: one job's kit, by name, whose objects, kinds, and verbs the script may also use. Leave it out to use the shared kit only.",
  "- job: the kind of job, and so its forms. A sheet if left out.",
  "- thing: what the work is about, in the visitor's own word, such as referral or order. At most 30 characters.",
  "- timer: when the work starts by itself, such as Every Monday at 9. Leave it out when a person or a system starts it.",
  "- values: up to 6 values the agent picks off the job, sample data only, each at most 40 characters.",
  "- words: up to 16 words the job and stations show, by name.",
  "- ways: what the tape prints for each way out, by mail, fax, or email.",
  "- alert: one or two lines of an alert a trouble sends, each at most 60 characters.",
  "- end: what the caption says once the run is done, at most 120 characters.",
  "- lightEachBeat: in a trouble, each beat lights its own station.",
  "- rules: up to 8 ifs in the chore, each in the visitor's own words, such as more than 50 guests. Each is { id, when, then, from, goOn, beats }: when it applies, at most 80 characters, what happens then, at most 120, from the beat where the run goes the other way, goOn the beat it goes on from, left out if the run stops, and beats are the other way, each with caption, verb, and at.",
  "- troubles: runs where something goes wrong. The failure plan adds these. Each is { id, label, from, goOn, beats }: from is the beat it starts at, goOn the beat the run goes on from, left out if the run stops, and beats are its own beats, each with caption, verb, and at.",
  "",
  "A beat may also have, as its verb's line in the kit says:",
  "- from: the station the job comes from, or the one to look at. via: a station it passes.",
  "- form: the form the job takes, one of its kind's forms.",
  "- way: for send, mail, fax, or email, or a station it rides out on.",
  "- signer: for sign, who signs, as a role such as the doctor. Never a name.",
  "- twice: for press and produce, it happens twice. again: for retry, the second try fails too, and for alert, the second alert.",
  "- missing: an item that is missing or no good, counted from 0 in values for the shared pick.",
  "- take and left: stock items that go, and how many are left at the start.",
  "- find, wire, says, back, to, and rival: for a kit's own verb, as its line says.",
  "- starts: for a trouble's first beat, the step whose start it picks up from.",
  "- tape: what the ledger tape prints at this beat.",
].join("\n");

/** B's second worked example: a job's own script, with its kit. */
export const SECOND_EXAMPLE = {
  kit: "sales-call-analysis",
  job: "call",
  end: "Done. This is a demo, so no real call was heard.",
  lightEachBeat: true,
  words: { unsure: "Low confidence" },
  cast: [
    { id: "call", object: "call-desk", label: "The call" },
    { id: "agent", object: "robot-desk", label: "The agent" },
    { id: "board", object: "team-board", label: "Team board" },
  ],
  beats: [
    {
      id: "ends",
      title: "The call ends",
      caption: "A sales call ends.",
      verb: "produce",
      at: "call",
      form: "cassette",
      tape: ["Call ended. Recording saved."],
    },
    {
      id: "transcript",
      title: "Make the transcript",
      caption: "The recording becomes a transcript.",
      verb: "convert",
      at: "agent",
      from: "call",
      form: "transcript",
      tape: ["Transcript ready."],
    },
    {
      id: "checklist",
      title: "Check the call",
      caption: "The agent checks it against the checklist.",
      verb: "check",
      at: "agent",
      tape: ["Checklist done."],
    },
    {
      id: "notes",
      title: "Write it up",
      caption: "It writes a summary and coaching notes.",
      verb: "write",
      at: "agent",
      form: "card",
      tape: ["Summary and notes written."],
    },
    {
      id: "file",
      title: "File it",
      caption: "It files them where the team works.",
      verb: "deliver",
      at: "board",
      from: "agent",
      tape: ["Filed to the team board."],
    },
  ],
  troubles: [
    {
      id: "bad-audio",
      label: "Bad audio",
      from: "transcript",
      beats: [
        {
          caption: "The audio is bad, so the transcript has gaps.",
          verb: "convert",
          at: "agent",
          from: "call",
          form: "transcript",
          missing: 1,
          tape: ["Audio has gaps."],
        },
        {
          caption: "It marks the card low confidence.",
          verb: "write",
          at: "agent",
          form: "card",
          tape: ["Marked low confidence."],
        },
        {
          caption: "When it can't hear, it says so, and a person listens.",
          verb: "ask",
          at: "agent",
          tape: ["Sent to a person to listen."],
        },
      ],
    },
  ],
};

interface Kit {
  kit: string;
  title: string;
}

const isKit = (value: unknown): value is Kit =>
  typeof value === "object" &&
  value !== null &&
  typeof (value as Kit).kit === "string" &&
  typeof (value as Kit).title === "string";

/** A: the shared kit whole, and one line for each job's kit. */
function sharedKitOnly(kitsJson: string): string {
  const parsed: unknown = JSON.parse(kitsJson);
  const kits = Array.isArray(parsed) ? parsed.filter(isKit) : [];
  const shared = kits.find((one) => one.kit === "shared");
  const jobs = kits.filter((one) => one.kit !== "shared");
  return [
    "The shared kit:",
    JSON.stringify(shared, null, 2),
    "Each job's own kit, by name. Before a script names one in kit and uses its objects, kinds, or verbs, call get_kit with its name to read it:",
    ...jobs.map((one) => `- ${one.kit}: ${one.title}`),
  ].join("\n");
}

/**
 * The format's four parts, as the model is told them: the words, the
 * schema, the kits, and the example. As they are, or in the form given.
 */
export function formatIn(parts: readonly string[], form: PromptForm): string[] {
  const [words = "", schema = "", kits = "", example = ""] = parts;
  return [
    form.schema === "short"
      ? "The script format in plain words, then the kits, then two worked examples, each as JSON. A script draws from the shared kit, and from at most one job's kit, which it names in kit. Use sample data only, never a key or a patient's details. Then call check_scene with the script."
      : words,
    form.schema === "short" ? SHORT_SCHEMA : schema,
    form.kits === "shared" ? sharedKitOnly(kits) : kits,
    form.schema === "short"
      ? [example, JSON.stringify(SECOND_EXAMPLE, null, 2)].join("\n\n")
      : example,
  ];
}
