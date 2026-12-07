// Overdue invoices reads an invoice export, picks the invoices past due, and
// posts a list of them to a Slack, Teams, or Discord channel when a person
// presses Send. It runs a setup page on this computer only.
package main

import (
	"bufio"
	"context"
	"errors"
	"fmt"
	"net"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"time"
)

func main() {
	if err := run(); err != nil {
		fmt.Println()
		fmt.Println("The program could not start.", err)
		fmt.Println("Press Enter to close this window.")
		bufio.NewReader(os.Stdin).ReadString('\n')
		os.Exit(1)
	}
}

func run() error {
	settings, err := loadSettings()
	if err != nil {
		return err
	}
	base, err := os.UserConfigDir()
	if err != nil {
		return errors.New("Could not find your settings folder.")
	}
	dir := filepath.Join(base, "overdue-invoices")

	// 127.0.0.1 only, and port 0 so the system picks a free port.
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		return errors.New("Could not open a port on this computer.")
	}
	port := ln.Addr().(*net.TCPAddr).Port

	app, err := NewApp(Config{
		Settings:    settings,
		Dir:         dir,
		Port:        port,
		Now:         time.Now,
		Log:         os.Stdout,
		SendTimeout: 20 * time.Second,
		ExitDelay:   5 * time.Second,
		IdleLimit:   15 * time.Minute,
	})
	if err != nil {
		return err
	}
	srv := &http.Server{
		Handler:           app.Handler(),
		ReadHeaderTimeout: 10 * time.Second,
		ReadTimeout:       60 * time.Second,
		WriteTimeout:      60 * time.Second,
		IdleTimeout:       60 * time.Second,
	}
	go srv.Serve(ln)

	addr := fmt.Sprintf("http://127.0.0.1:%d/?t=%s", port, app.token)
	fmt.Println(settings.Name + " is running.")
	fmt.Println()
	fmt.Println("Your setup page should open in your browser now. If it does not, copy this address into your browser:")
	fmt.Println()
	fmt.Println("  " + addr)
	fmt.Println()
	fmt.Println("Keep this window open while you use the page. Closing this window stops the program.")
	fmt.Println("Your chat address and the run log are kept in " + dir)
	fmt.Println()
	if err := openBrowser(addr); err != nil {
		fmt.Println("Could not open your browser. Copy the address above into it.")
	}

	ctx, cancel := signal.NotifyContext(context.Background(), os.Interrupt)
	defer cancel()
	tick := time.NewTicker(30 * time.Second)
	defer tick.Stop()
wait:
	for {
		select {
		case <-app.Done():
			break wait
		case <-ctx.Done():
			break wait
		case <-tick.C:
			app.checkIdle()
		}
	}

	shutdown, cancelShutdown := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancelShutdown()
	srv.Shutdown(shutdown)
	fmt.Println("The program has stopped. You can close this window.")
	return nil
}
