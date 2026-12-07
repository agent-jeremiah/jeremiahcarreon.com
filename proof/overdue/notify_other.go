//go:build !windows

package main

import (
	"bufio"
	"fmt"
	"os"
)

// On macOS and Linux the program runs in a terminal window, so it speaks
// there.

func showAddress(addr string) {
	fmt.Println("Your browser did not open the setup page. Copy this address into your browser:")
	fmt.Println()
	fmt.Println("  " + addr)
	fmt.Println()
}

func showError(text string) {
	fmt.Println()
	fmt.Println(text)
	fmt.Println("Press Enter to close this window.")
	bufio.NewReader(os.Stdin).ReadString('\n')
}
