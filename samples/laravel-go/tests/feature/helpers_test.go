package feature

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"go.laravel.com/laraveltest"

	"app/fields"
	"app/tests"
)

// beat is one line of a trace.
type beat struct {
	Step string      `json:"step"`
	Data fields.List `json:"data"`
}

// run runs the command the way site.json does, and returns what it
// printed.
func run(t *testing.T, client *laraveltest.Client, options string) string {
	t.Helper()
	res := client.Command(strings.TrimSpace("prior-auth:run " + options))
	if res.Code != 0 {
		t.Fatalf("the run did not finish: code %d, %v\n%s", res.Code, res.Err, res.Stderr)
	}

	return res.Stdout
}

// beats runs the command and reads its trace.
func beats(t *testing.T, client *laraveltest.Client, options string) []beat {
	t.Helper()

	return parse(t, run(t, client, options))
}

func parse(t *testing.T, output string) []beat {
	t.Helper()
	var out []beat
	for _, line := range strings.Split(strings.TrimRight(output, "\n"), "\n") {
		var b beat
		decoder := json.NewDecoder(strings.NewReader(line))
		decoder.DisallowUnknownFields()
		if err := decoder.Decode(&b); err != nil {
			t.Fatalf("a trace line is not a plain beat: %v\n%s", err, line)
		}
		out = append(out, b)
	}

	return out
}

func steps(beats []beat) []string {
	out := make([]string, len(beats))
	for i, b := range beats {
		out[i] = b.Step
	}

	return out
}

// dataOf returns the data of the one beat with this step id.
func dataOf(t *testing.T, beats []beat, step string) fields.List {
	t.Helper()
	all := allDataOf(beats, step)
	if len(all) != 1 {
		t.Fatalf("the trace should have one %s beat, and has %d", step, len(all))
	}

	return all[0]
}

func allDataOf(beats []beat, step string) []fields.List {
	var out []fields.List
	for _, b := range beats {
		if b.Step == step {
			out = append(out, b.Data)
		}
	}

	return out
}

func get(t *testing.T, data fields.List, key string) string {
	t.Helper()
	value, ok := data.Get(key)
	if !ok {
		t.Fatalf("no %s in %v", key, data)
	}

	return value
}

// sample reads a file from the sample's own folder.
func sample(t *testing.T, name string) string {
	t.Helper()
	b, err := os.ReadFile(filepath.Join("..", "..", name))
	if err != nil {
		t.Fatal(err)
	}

	return string(b)
}

func newClient(t *testing.T) *laraveltest.Client {
	t.Helper()

	return tests.New(t)
}

func equal[T comparable](t *testing.T, want, got []T) {
	t.Helper()
	if len(want) != len(got) {
		t.Fatalf("want %v\n got %v", want, got)
	}
	for i := range want {
		if want[i] != got[i] {
			t.Fatalf("want %v\n got %v", want, got)
		}
	}
}
