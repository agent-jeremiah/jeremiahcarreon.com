// Package fields keeps a list of named text values in the order they came
// in. Go's maps forget order, and the traces show values in order.
package fields

import (
	"bytes"
	"encoding/json"
	"errors"
)

// Field is one named text value.
type Field struct {
	Key   string
	Value string
}

// List is a list of fields in order. It reads and writes a JSON object.
type List []Field

// Of builds a list from key and value pairs: Of("a", "1", "b", "2").
func Of(pairs ...string) List {
	if len(pairs)%2 != 0 {
		panic("fields.Of needs a value for every key")
	}
	list := make(List, 0, len(pairs)/2)
	for i := 0; i < len(pairs); i += 2 {
		list = append(list, Field{pairs[i], pairs[i+1]})
	}

	return list
}

// Get returns the value for key.
func (l List) Get(key string) (string, bool) {
	for _, f := range l {
		if f.Key == key {
			return f.Value, true
		}
	}

	return "", false
}

// Keys returns the keys in order.
func (l List) Keys() []string {
	keys := make([]string, len(l))
	for i, f := range l {
		keys[i] = f.Key
	}

	return keys
}

// Without returns the list with key left out.
func (l List) Without(key string) List {
	out := make(List, 0, len(l))
	for _, f := range l {
		if f.Key != key {
			out = append(out, f)
		}
	}

	return out
}

// MarshalJSON writes the list as one JSON object, in order, with no
// escaping of HTML characters.
func (l List) MarshalJSON() ([]byte, error) {
	var out bytes.Buffer
	out.WriteByte('{')
	for i, f := range l {
		if i > 0 {
			out.WriteByte(',')
		}
		out.Write(text(f.Key))
		out.WriteByte(':')
		out.Write(text(f.Value))
	}
	out.WriteByte('}')

	return out.Bytes(), nil
}

// UnmarshalJSON reads one JSON object whose values are all text, and keeps
// its order.
func (l *List) UnmarshalJSON(data []byte) error {
	decoder := json.NewDecoder(bytes.NewReader(data))
	if token, err := decoder.Token(); err != nil || token != json.Delim('{') {
		return errors.New("fields: want a JSON object")
	}
	list := List{}
	for decoder.More() {
		key, err := decoder.Token()
		if err != nil {
			return err
		}
		var value string
		if err := decoder.Decode(&value); err != nil {
			return errors.New("fields: every value must be text")
		}
		list = append(list, Field{key.(string), value})
	}
	*l = list

	return nil
}

func text(s string) []byte {
	var out bytes.Buffer
	encoder := json.NewEncoder(&out)
	encoder.SetEscapeHTML(false)
	_ = encoder.Encode(s)

	return bytes.TrimRight(out.Bytes(), "\n")
}

// Quote writes one text value as JSON, the way MarshalJSON writes values.
func Quote(s string) []byte { return text(s) }
