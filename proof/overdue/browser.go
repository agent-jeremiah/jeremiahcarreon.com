package main

import (
	"os/exec"
	"runtime"
)

// browserCommand names the program that opens a web address in the default
// browser. The address is one argument in a list, never part of a shell
// string. On Windows, "cmd /c start" would cut the address at its first &,
// so rundll32 is used instead.
func browserCommand(goos, url string) (string, []string) {
	switch goos {
	case "windows":
		return "rundll32", []string{"url.dll,FileProtocolHandler", url}
	case "darwin":
		return "open", []string{url}
	default:
		return "xdg-open", []string{url}
	}
}

func openBrowser(url string) error {
	name, args := browserCommand(runtime.GOOS, url)
	cmd := exec.Command(name, args...)
	if err := cmd.Start(); err != nil {
		return err
	}
	go cmd.Wait()
	return nil
}
