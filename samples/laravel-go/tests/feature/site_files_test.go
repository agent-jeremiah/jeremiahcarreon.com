package feature

import (
	"encoding/json"
	"io/fs"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"testing"

	"app/data"
)

// The site's code view reads site.json, the step marks in the flow file,
// and the trouble marks wherever they are. These tests hold all three to
// the shape the site expects.

var markSteps = []string{"press", "request", "watch", "alert", "retry", "answer", "pick", "letter", "sign", "send"}

var markTroubles = []string{"ehr-down", "missing-field", "sent-twice", "wrong-person"}

type siteFile struct {
	Language  string `json:"language"`
	Framework string `json:"framework"`
	Beta      bool   `json:"beta"`
	Job       string `json:"job"`
	Flow      string `json:"flow"`
	Files     []struct {
		Path  string `json:"path"`
		Title string `json:"title"`
	} `json:"files"`
	Run  string `json:"run"`
	Test string `json:"test"`
}

func site(t *testing.T) siteFile {
	t.Helper()
	raw := sample(t, "site.json")
	var keys map[string]json.RawMessage
	if err := json.Unmarshal([]byte(raw), &keys); err != nil {
		t.Fatal(err)
	}
	var names []string
	for key := range keys {
		names = append(names, key)
	}
	slices.Sort(names)
	equal(t, []string{"beta", "files", "flow", "framework", "job", "language", "run", "runs", "test"}, names)

	var s siteFile
	if err := json.Unmarshal([]byte(raw), &s); err != nil {
		t.Fatal(err)
	}

	return s
}

type mark struct{ kind, id, body string }

var (
	opens   = regexp.MustCompile(`^\s*// (step|trouble): (\S+)$`)
	ends    = regexp.MustCompile(`^\s*// end (step|trouble)$`)
	anyMark = regexp.MustCompile(`// (step:|trouble:|end step|end trouble)`)
	id      = regexp.MustCompile(`^[a-z0-9-]+$`)
)

// marks reads the marks of a file. It fails on a mark that opens inside
// another, one that shares a line with code, or one that never ends.
func marks(t *testing.T, path string) []mark {
	t.Helper()
	var found []mark
	var open *mark
	var body []string
	for n, line := range strings.Split(sample(t, path), "\n") {
		where := path + ":" + strconv.Itoa(n+1)
		switch {
		case opens.MatchString(line):
			m := opens.FindStringSubmatch(line)
			if !id.MatchString(m[2]) {
				t.Errorf("a mark id at %s has odd characters", where)
			}
			if open != nil {
				t.Fatalf("a mark opens inside another at %s", where)
			}
			open, body = &mark{kind: m[1], id: m[2]}, nil
		case ends.MatchString(line):
			m := ends.FindStringSubmatch(line)
			if open == nil || open.kind != m[1] {
				t.Fatalf("a mark ends that never opened, or ends the wrong kind, at %s", where)
			}
			open.body = strings.Join(body, "\n")
			found = append(found, *open)
			open = nil
		case anyMark.MatchString(line):
			t.Fatalf("a mark shares %s with code", where)
		default:
			body = append(body, line)
		}
	}
	if open != nil {
		t.Fatalf("a mark in %s never ends", path)
	}

	return found
}

func goFiles(t *testing.T) []string {
	t.Helper()
	var files []string
	root := filepath.Join("..", "..")
	err := filepath.WalkDir(root, func(path string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if d.IsDir() && (d.Name() == "tests" || d.Name() == "vendor") {
			return filepath.SkipDir
		}
		if strings.HasSuffix(path, ".go") {
			rel, _ := filepath.Rel(root, path)
			files = append(files, filepath.ToSlash(rel))
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}

	return files
}

func ids(found []mark, kind string) []string {
	var out []string
	for _, m := range found {
		if m.kind == kind {
			out = append(out, m.id)
		}
	}

	return out
}

func TestSiteJSONNamesTheSampleAndItsTwoCommands(t *testing.T) {
	s := site(t)

	// The MCP server's blueprints read the job to tie the sample to it.
	if s.Language != "Go" || s.Framework != "Laravel Go" || !s.Beta || s.Job != "prior-authorization" || s.Flow != "priorauth/run.go" {
		t.Fatalf("site.json: %+v", s)
	}
	if s.Run != "docker compose run --rm sample ./app prior-auth:run" || s.Test != "docker compose run --rm sample go test ./..." {
		t.Fatalf("commands: %q and %q", s.Run, s.Test)
	}
}

func TestEveryFileSiteJSONListsExistsAndHasATitle(t *testing.T) {
	s := site(t)
	if len(s.Files) == 0 || s.Files[0].Path != s.Flow {
		t.Fatal("the flow file should be shown first")
	}
	for _, f := range s.Files {
		if _, err := os.Stat(filepath.Join("..", "..", f.Path)); err != nil || strings.TrimSpace(f.Title) == "" {
			t.Errorf("%s: %v, title %q", f.Path, err, f.Title)
		}
	}
}

func TestTheFlowFileMarksEachStepOnce(t *testing.T) {
	got := ids(marks(t, site(t).Flow), "step")
	slices.Sort(got)
	want := slices.Clone(markSteps)
	slices.Sort(want)

	equal(t, want, got)
}

func TestTheSevenStoryboardStepsAreMarkedInTheOrderTheyRun(t *testing.T) {
	var got []string
	for _, step := range ids(marks(t, site(t).Flow), "step") {
		if slices.Contains(storyboard, step) {
			got = append(got, step)
		}
	}

	equal(t, storyboard, got)
}

func TestNoStepMarkIsOutsideTheFlowFile(t *testing.T) {
	flow := site(t).Flow
	for _, path := range goFiles(t) {
		if path != flow && len(ids(marks(t, path), "step")) > 0 {
			t.Errorf("%s has a step mark", path)
		}
	}
}

func TestEachTroubleIsMarkedOnceInAFileSiteJSONLists(t *testing.T) {
	var listed []string
	for _, f := range site(t).Files {
		listed = append(listed, f.Path)
	}
	where := map[string][]string{}
	for _, path := range goFiles(t) {
		for _, m := range marks(t, path) {
			if m.kind == "trouble" {
				if strings.TrimSpace(m.body) == "" {
					t.Errorf("the %s mark holds no code", m.id)
				}
				where[m.id] = append(where[m.id], path)
			}
		}
	}

	var got []string
	for trouble, paths := range where {
		got = append(got, trouble)
		if len(paths) != 1 || !slices.Contains(listed, paths[0]) {
			t.Errorf("%s is marked in %v, and should be marked once in a listed file", trouble, paths)
		}
	}
	slices.Sort(got)
	equal(t, markTroubles, got)
}

func TestEveryStepInEveryTraceHasAMark(t *testing.T) {
	for _, trace := range traces {
		for _, b := range parse(t, sample(t, trace.file)) {
			if !slices.Contains(markSteps, b.Step) {
				t.Errorf("%s has an unmarked step %s", trace.file, b.Step)
			}
		}
	}
}

func TestComposeHasTheCommandServiceAndAQueueWorkerAndNoNetwork(t *testing.T) {
	compose := sample(t, "compose.yaml")
	services := strings.SplitN(strings.SplitN(compose, "\nservices:\n", 2)[1], "\nvolumes:", 2)[0]
	var names []string
	for _, m := range regexp.MustCompile(`(?m)^  ([a-z-]+):$`).FindAllStringSubmatch(services, -1) {
		names = append(names, m[1])
	}

	equal(t, []string{"sample", "worker"}, names)
	// Every service runs with no network at all.
	if strings.Count(compose, "network_mode: none") != 2 {
		t.Error("every service should have no network")
	}
	if !regexp.MustCompile(`(?m)^  worker:\n(    .*\n)*?    command: .*\./app queue:work`).MatchString(compose) {
		t.Error("the worker should run queue:work")
	}
	// The command service only runs when it is named, so
	// "docker compose up" starts the worker alone.
	if !regexp.MustCompile(`(?m)^  sample:\n(    .*\n)*?    profiles: \["cli"\]`).MatchString(compose) {
		t.Error("the command service should have the cli profile")
	}
}

func TestTheSampleDataHoldsNoNumberButTheMemberID(t *testing.T) {
	digit := regexp.MustCompile(`\d`)
	for name, text := range map[string]string{"ehr.json": string(data.EHR), "recorded-pick.json": string(data.RecordedPick), "letter.txt": data.Letter} {
		if digit.MatchString(strings.ReplaceAll(text, "SAMPLE-0001", "")) {
			t.Errorf("%s holds a number", name)
		}
	}
}

func TestTheRecordedModelReplySaysWhatItIs(t *testing.T) {
	var reply struct{ Note string }
	if err := json.Unmarshal(data.RecordedPick, &reply); err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(reply.Note, "recorded model reply") || !strings.Contains(reply.Note, "No model is called") {
		t.Fatalf("note: %q", reply.Note)
	}
}
