package main

import "time"

// pageWait is how long the program waits for the browser to open the setup
// page before it shows the address another way.
const pageWait = 15 * time.Second

// offerAddress asks the browser to open the setup page. If the browser
// cannot be started, or the page is not opened within wait, it calls show
// with the address, so the person can open it by hand.
func offerAddress(addr string, open func(string) error, opened <-chan struct{}, wait time.Duration, show func(addr string)) {
	if err := open(addr); err != nil {
		show(addr)
		return
	}
	timer := time.NewTimer(wait)
	defer timer.Stop()
	select {
	case <-opened:
	case <-timer.C:
		show(addr)
	}
}

// noBrowserText is what the Windows message box says. copied says whether
// the address is on the clipboard.
func noBrowserText(addr string, copied bool) string {
	how := "Open your browser and type this address into its address bar:"
	if copied {
		how = "The address is copied. Open your browser, click its address bar, press Ctrl+V, then press Enter."
	}
	return "Your browser did not open the setup page.\n\n" + how + "\n\n" + addr +
		"\n\nThe program keeps running without a window. To stop it, press \"Quit the program\" on the setup page."
}
