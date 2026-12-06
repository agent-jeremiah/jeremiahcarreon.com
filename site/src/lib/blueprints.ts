// The blueprints page: each job on the site, in five parts, with a mark
// where a part is ready and a link to it.
//
// - Watch: the scene on the site.
// - Read: the tested sample's code.
// - Build: a guided walk through building it.
// - Deploy: the files that put it live.
// - Operate: health, logs, and alerts.
//
// The jobs come from site/src/data/build-items.ts, the same file as the
// jobs list and the MCP server. A part is ready by the same rules the MCP
// server uses (pull request 79). A scene is drawn when its file is in
// site/src/jobs, or when its job folder there is switched on. A sample
// counts for a job when its site.json names the job. A sample's deploy
// files are the ones that put it live.

export const PARTS = ["watch", "read", "build", "deploy", "operate"] as const;
export type Part = (typeof PARTS)[number];

export const PART_NAMES: Record<Part, string> = {
  watch: "Watch",
  read: "Read",
  build: "Build",
  deploy: "Deploy",
  operate: "Operate",
};

/** What a sample's site.json says, as far as this page needs. */
export interface SampleInfo {
  /** Its folder under samples/. */
  name: string;
  /** The job it is for, if its site.json names one. */
  job?: string;
  /** The files it lists. */
  files: string[];
}

export interface Inputs {
  /** The jobs whose scene is drawn. */
  scenes: readonly string[];
  samples: readonly SampleInfo[];
  /** The jobs with a guided build, and where it starts. */
  guided: Readonly<Record<string, string>>;
  /** The repo's address, for links to a sample's files. */
  repo: string;
}

export interface Cell {
  part: Part;
  /** Where the part is, when it is ready. None: it is coming. */
  href?: string;
}

export interface Row {
  id: string;
  title: string;
  cells: Cell[];
}

/**
 * The jobs whose scene is drawn: each scene file of its own in src/jobs,
 * such as prior-authorization.ts, then each job folder whose switch is
 * on. A test or a script beside a scene file is not a scene.
 */
export function drawnScenes(
  sceneFiles: readonly string[],
  folders: readonly { id: string; on: boolean }[],
): string[] {
  const own = sceneFiles
    .map((file) => file.slice(file.lastIndexOf("/") + 1))
    .filter((name) => /^[a-z0-9-]+\.ts$/.test(name))
    .map((name) => name.slice(0, -".ts".length));
  const fromKit = folders.filter((job) => job.on).map((job) => job.id);
  return [...new Set([...own, ...fromKit])];
}

/** Files that put a sample live: Docker, Compose, Terraform, and the like. */
export function isDeployFile(path: string): boolean {
  const name = path.slice(path.lastIndexOf("/") + 1);
  return (
    /^(infra|terraform|deploy)\//.test(path) ||
    /^(Dockerfile|Containerfile|(docker-)?compose\.ya?ml)$/i.test(name) ||
    /\.(tf|hcl)$/.test(name)
  );
}

/** Where one part of one job is, or nothing when it is not ready yet. */
function hrefOf(part: Part, id: string, inputs: Inputs): string | undefined {
  const samples = inputs.samples.filter((one) => one.job === id);
  const tree = (name: string) => `${inputs.repo}/tree/main/samples/${name}`;
  switch (part) {
    case "watch":
      return inputs.scenes.includes(id) ? `/job/${id}` : undefined;
    case "read":
      // It links to the first sample for the job.
      return samples.length === 0 ? undefined : tree(samples[0].name);
    case "build":
      return Object.hasOwn(inputs.guided, id) ? inputs.guided[id] : undefined;
    case "deploy": {
      for (const sample of samples) {
        const file = sample.files.find(isDeployFile);
        if (file !== undefined) {
          return `${inputs.repo}/blob/main/samples/${sample.name}/${file}`;
        }
      }
      return undefined;
    }
    case "operate":
      // The MCP server's Operate part is one checklist for every job. No
      // job has its own yet, so none is marked.
      return undefined;
  }
}

/** One row for each job, in the order given, with a cell for each part. */
export function blueprintRows(
  items: readonly { id: string; title: string }[],
  inputs: Inputs,
): Row[] {
  return items.map((item) => ({
    id: item.id,
    title: item.title,
    cells: PARTS.map((part) => {
      const href = hrefOf(part, item.id, inputs);
      return href === undefined ? { part } : { part, href };
    }),
  }));
}

/** A sample's site.json, read for the job it names and the files it lists. */
export function sampleInfo(name: string, raw: unknown): SampleInfo {
  const site = (typeof raw === "object" && raw !== null ? raw : {}) as {
    job?: unknown;
    files?: unknown;
  };
  const files = Array.isArray(site.files)
    ? site.files
        .map((file: unknown) =>
          typeof file === "string"
            ? file
            : typeof file === "object" &&
                file !== null &&
                typeof (file as { path?: unknown }).path === "string"
              ? (file as { path: string }).path
              : undefined,
        )
        .filter((path): path is string => path !== undefined)
    : [];
  return typeof site.job === "string" && site.job !== ""
    ? { name, job: site.job, files }
    : { name, files };
}
