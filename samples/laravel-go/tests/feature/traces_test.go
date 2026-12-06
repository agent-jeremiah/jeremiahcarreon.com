package feature

import (
	"regexp"
	"strings"
	"testing"
)

// The site's data panel shows the committed traces. These tests run the
// job fresh and check that its output is each file, byte for byte. So the
// panel shows what CI ran.

var traces = []struct{ file, options string }{
	{"trace.json", ""},
	{"trace-fail.json", failAt},
	{"trace-ehr-down.json", "--trouble=ehr-down"},
	{"trace-sent-twice.json", "--trouble=sent-twice"},
	{"trace-wrong-person.json", "--trouble=wrong-person"},
	{"trace-missing-field.json", "--trouble=missing-field"},
}

func TestAFreshRunPrintsExactlyTheCommittedTrace(t *testing.T) {
	for _, trace := range traces {
		t.Run(trace.file, func(t *testing.T) {
			committed := sample(t, trace.file)
			if committed == "" {
				t.Fatal("the committed trace is empty")
			}
			if got := run(t, newClient(t), trace.options); got != committed {
				t.Fatalf("a fresh run printed\n%s\nand %s holds\n%s", got, trace.file, committed)
			}
		})
	}
}

func TestTheCommittedTracesHoldNoNumberButTheMemberID(t *testing.T) {
	digit := regexp.MustCompile(`\d`)
	for _, trace := range traces {
		if digit.MatchString(strings.ReplaceAll(sample(t, trace.file), "SAMPLE-0001", "")) {
			t.Errorf("%s holds a number", trace.file)
		}
	}
}

func TestTheSixRunsPrintSixDifferentTraces(t *testing.T) {
	client := newClient(t)
	seen := map[string]bool{}
	for _, trace := range traces {
		seen[run(t, client, trace.options)] = true
	}

	if len(seen) != len(traces) {
		t.Fatalf("%d different traces", len(seen))
	}
}

func TestASecondRunInTheSameAppPrintsOnlyItsOwnBeats(t *testing.T) {
	client := newClient(t)
	run(t, client, "--trouble=missing-field")

	if run(t, client, "") != sample(t, "trace.json") {
		t.Fatal("the second run's trace is not trace.json")
	}
}
