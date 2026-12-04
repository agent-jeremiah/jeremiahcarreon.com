# One-liner URL grammar

Status: written in Phase 0. Nothing here is built yet. The first tool, `service`, ships in Phase 2a.

The URL is the whole interface. A person can read it, change one word, and know what they will get.

## The shape

```text
https://jeremiahcarreon.com/new/<tool>/<name>[.sh | .tar.gz][?<options>]
```

As printed on the site:

```sh
curl --proto '=https' --tlsv1.2 -fsSL "https://jeremiahcarreon.com/new/service/billing-api?lang=python&cloud=aws" | sh
```

| Part | Rule |
| --- | --- |
| Scheme and host | `https://jeremiahcarreon.com` only. Every printed one-liner includes `https://` and quotes the URL. |
| `<tool>` | One of `service`, `agent`, `mcp`. A tool joins the list when it is released. |
| `<name>` | The folder and repo name. Rules are below. |
| Suffix | None, `.sh`, or `.tar.gz`. |
| `<options>` | `key=value` pairs joined by `&`. Each tool has a fixed list of keys. Each key has a fixed list of values. |

`audit` is the one tool that takes no name. It lives at `/audit` and gets its own short grammar in Phase 4.

## The name

A name is 2 to 40 characters. It starts with a lowercase letter. After that come lowercase letters, digits, and single hyphens. It ends with a letter or a digit.

```text
^[a-z][a-z0-9]*(-[a-z0-9]+)*$     and 2 to 40 characters long
```

This is stricter than the starting rule, `^[a-z][a-z0-9-]{1,39}$`, in two ways. A name can't end with a hyphen, and it can't have two hyphens in a row. The name becomes a container image name, a package name, and a cloud service name, and some of those are stricter than the starting rule. Cloud Run refuses a name that ends with a hyphen. Azure Container Apps refuses that and a double hyphen.

One rule depends on an option. With `cloud=azure`, a name longer than 31 characters gets a 400. Azure's docs give the limit for Container Apps as 32 in one place and as under 32 in another, so the grammar stops at 31.

Other cloud resources have naming rules of their own. Each module derives those names from the service name by a fixed rule, so the name never has to satisfy all of them.

A few names are refused because Windows can't check out a folder with that name: `con`, `prn`, `aux`, `nul`, and `com` or `lpt` followed by one digit.

The name never becomes code. It is used as the folder name, the repo name, the image name, and the project name in package files. No name can break the generated source.

## Options

- The query string is `key=value` pairs joined by `&`.
- A key appears once at most.
- A value is one word from that key's list. A key that takes several values takes them joined by commas, with no repeats.
- Order doesn't matter. `?cloud=aws&lang=python` and `?lang=python&cloud=aws` return the same bytes.
- Writing out a default returns the same bytes as leaving it off.
- With no options at all, the defaults apply, so the shortest command works.

Options for `service`:

| Key | Values | Default | What it does |
| --- | --- | --- | --- |
| `lang` | `typescript`, `php`, `python` | `typescript` | Picks the template. `php` is Laravel. |
| `cloud` | Any of `aws`, `gcp`, `azure` | None | Adds an `infra/<cloud>/` folder for each one. With none, no infra folder is made. |
| `github` | `private`, `public` | None | After the first commit, the script runs `gh repo create` with that visibility. Without this key the script never uses the network. |
| `dry-run` | `1` | Off | The script prints the file tree and exits. It writes nothing. |

That is the whole list. Every option multiplies the test matrix, so each one has to earn its place.

A language or cloud joins its list only after the release rule is met. Until then that value gets a 400 on the live site.

`github` and `dry-run` change what the script does, not the files. They are refused together with `.tar.gz`.

## What comes back

| Request | Response |
| --- | --- |
| No suffix, and the `Accept` header includes `text/html` | The read-before-you-run page: the file tree, every file, the script, and its SHA-256. |
| No suffix, any other `Accept` header | The script, as plain text. |
| `.sh` | The script, always. The read page links to it as the raw script. |
| `.tar.gz` | The same files as a tarball, for people who won't pipe a script into a shell. |

A browser asks for `text/html`. curl and wget don't. So one URL gives a person a page and gives a shell a script. The read page builds its script from the same generator call that answers curl, so it shows the same bytes.

Headers on a 200:

| Header | On | Value |
| --- | --- | --- |
| `X-Template-Version` | All | The commit that last changed the templates or the generator. |
| `X-Git-Tree` | All | The git tree hash of the generated files. |
| `X-Script-Sha256` | Script and read page | SHA-256 of the script, in hex. |
| `X-Archive-Sha256` | Tarball | SHA-256 of the tarball, in hex. |
| `Vary` | All | `Accept` |

The same URL and the same template version always return the same bytes. A golden file in the repo holds the hashes for a fixed list of URLs, so a change to any output shows up in review as a changed hash.

The tree hash ties a real repo to the generator. In a repo the script just made, `git rev-parse 'HEAD^{tree}'` prints the value from `X-Git-Tree`. The script adds each file by name, so a personal gitignore can't change the tree.

The generator package carries its own gzip code. Tarball bytes don't depend on whether it runs in the Worker, a browser, or a test.

## What gets refused

The URL is untrusted input. The Worker checks it before anything else, and nothing from the URL reaches the script unless it passed.

| Case | Response |
| --- | --- |
| Unknown tool, bad name, unknown key, unknown value, repeated key, or empty value | `400` |
| Any character outside `a-z`, `0-9`, and `/ . - ? = & ,` in the path or query. That includes `%`. | `400` |
| A path and query longer than 200 characters | `400` |
| `.tar.gz` together with `github` or `dry-run` | `400` |
| A method other than `GET` or `HEAD` | `405` |
| Too many requests from one address | `429` with `Retry-After` |

A 400 is one plain line that names the rule that failed. It never repeats the bad input back.

Values that pass are still written into the script inside single quotes. The function that writes them refuses anything outside the safe set a second time, so a mistake in the first check can't reach a shell.

The check runs on the URL as the Worker receives it. Cloudflare cleans up a URL first. It resolves `../` and decodes a harmless escape such as `%61` into the letter it stands for. So some odd URLs arrive as a plain valid one and get a normal answer, and the rest get a 400. The promise is the same either way: nothing reaches the script that didn't pass the check. The cleanup setting is pinned in `infra/`.

Hostile input is tested twice. The parser gets the raw string. Then the same request goes over HTTP to the deployed Worker, and the test records what came back. The list starts with `;`, `$()`, backticks, newlines, `../`, lookalike characters, and oversized values, each plain and percent-encoded.

## What the script promises

- POSIX `sh` with `set -eu`. Clean under ShellCheck. Tested in dash, bash, and zsh on Linux and macOS.
- The body sits in a function that is called on the last line. A download that is cut off runs nothing.
- It takes no arguments. Everything comes from the URL.
- All checks run before the first write. It stops if the folder exists, if git is missing, if git has no name and email set, or if `github` was asked for and `gh` isn't logged in.
- No sudo. No writes outside the new folder. No second download. No telemetry. Nothing installed.
- `git init` and the first commit happen on your machine.

## Three ways to use one URL

1. Pipe it to `sh`. The shortest path.
2. Open it in a browser first and read every file. Then download the script, check its hash against the page, and run it. The read page prints those commands. They are tested on Linux and macOS before they are printed.
3. Add `.tar.gz` and unpack it yourself.

## Examples

| URL path and query | Result |
| --- | --- |
| `/new/service/billing-api` | TypeScript service, no infra folder |
| `/new/service/billing-api?lang=python&cloud=aws` | Python service with `infra/aws/` |
| `/new/service/billing-api?cloud=gcp,aws` | TypeScript service with `infra/aws/` and `infra/gcp/` |
| `/new/service/billing-api?dry-run=1` | A script that prints the file tree and exits |
| `/new/service/billing-api.tar.gz?lang=php` | A tarball of the Laravel service |
| `/new/service/Billing-API` | `400`. Uppercase is outside the allowed characters. |
| `/new/service/billing-api?lang=rust` | `400`. `rust` is not on the list for `lang`. |
| `/new/service/billing-api?utm_source=x` | `400`. `utm_source` is not a key for `service`. |
