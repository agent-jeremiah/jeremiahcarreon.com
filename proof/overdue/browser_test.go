package main

import (
	"slices"
	"testing"
)

func TestBrowserCommand(t *testing.T) {
	url := "http://127.0.0.1:5000/?t=abc&x=1"
	cases := map[string][]string{
		"windows": {"rundll32", "url.dll,FileProtocolHandler", url},
		"darwin":  {"open", url},
		"linux":   {"xdg-open", url},
		"freebsd": {"xdg-open", url},
	}
	for goos, want := range cases {
		name, args := browserCommand(goos, url)
		got := append([]string{name}, args...)
		if !slices.Equal(got, want) {
			t.Errorf("%s: %q, want %q", goos, got, want)
		}
	}
}
