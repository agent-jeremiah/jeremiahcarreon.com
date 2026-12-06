package priorauth

import (
	"bytes"
	"encoding/json"
	"fmt"
	"strings"
)

// Field is one named value, as a plain string.
type Field struct {
	Key   string
	Value string
}

// Fields keeps its values in order, so a trace prints them in the order the
// job wrote them.
type Fields []Field

// Get returns the value of key, and false when there is none.
func (f Fields) Get(key string) (string, bool) {
	for _, field := range f {
		if field.Key == key {
			return field.Value, true
		}
	}

	return "", false
}

// Trace is what one run did, beat by beat. Each beat names a step and holds
// the values at that moment, as plain strings. The run command prints one
// JSON line for each beat, and the site's data panel reads those lines.
type Trace struct {
	beats []beat
}

type beat struct {
	step string
	data Fields
}

// Beat adds a beat. Its values come in pairs of key and value, as in
// Beat("press", "member", member, "by", "staff").
func (t *Trace) Beat(step string, pairs ...string) {
	if len(pairs)%2 != 0 {
		panic(fmt.Sprintf("the %s beat needs a value for each key", step))
	}
	data := make(Fields, 0, len(pairs)/2)
	for i := 0; i < len(pairs); i += 2 {
		data = append(data, Field{Key: pairs[i], Value: pairs[i+1]})
	}
	t.BeatFields(step, data)
}

// BeatFields adds a beat that holds these fields, in their order.
func (t *Trace) BeatFields(step string, data Fields) {
	t.beats = append(t.beats, beat{step: step, data: data})
}

// Lines returns one JSON line for each beat, such as
// {"step":"press","data":{"member":"SAMPLE-0001","by":"staff"}}.
func (t *Trace) Lines() []string {
	lines := make([]string, 0, len(t.beats))
	for _, b := range t.beats {
		var line strings.Builder
		line.WriteString(`{"step":` + quote(b.step) + `,"data":{`)
		for i, field := range b.data {
			if i > 0 {
				line.WriteString(",")
			}
			line.WriteString(quote(field.Key) + ":" + quote(field.Value))
		}
		line.WriteString("}}")
		lines = append(lines, line.String())
	}

	return lines
}

// quote writes text as a JSON string. It leaves <, >, and & as they are.
func quote(text string) string {
	var out bytes.Buffer
	encoder := json.NewEncoder(&out)
	encoder.SetEscapeHTML(false)
	if err := encoder.Encode(text); err != nil {
		panic(err)
	}

	return strings.TrimSuffix(out.String(), "\n")
}
