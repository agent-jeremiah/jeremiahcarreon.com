//go:build windows

package main

import (
	"syscall"
	"unsafe"
)

// The Windows build has no console window (it is linked with
// -H windowsgui), so the program speaks through message boxes. These calls
// use Go's own syscall package and the system's user32 and kernel32
// libraries. Nothing else is added.
// Source: https://learn.microsoft.com/en-us/windows/win32/api/winuser/nf-winuser-messageboxw
// Source: https://learn.microsoft.com/en-us/windows/win32/dataxchg/using-the-clipboard
var (
	user32   = syscall.NewLazyDLL("user32.dll")
	kernel32 = syscall.NewLazyDLL("kernel32.dll")

	procMessageBoxW      = user32.NewProc("MessageBoxW")
	procOpenClipboard    = user32.NewProc("OpenClipboard")
	procCloseClipboard   = user32.NewProc("CloseClipboard")
	procEmptyClipboard   = user32.NewProc("EmptyClipboard")
	procSetClipboardData = user32.NewProc("SetClipboardData")
	procGlobalAlloc      = kernel32.NewProc("GlobalAlloc")
	procGlobalFree       = kernel32.NewProc("GlobalFree")
	procGlobalLock       = kernel32.NewProc("GlobalLock")
	procGlobalUnlock     = kernel32.NewProc("GlobalUnlock")
	procRtlMoveMemory    = kernel32.NewProc("RtlMoveMemory")
)

const (
	mbOK            = 0x00000000
	mbIconError     = 0x00000010
	mbIconInfo      = 0x00000040
	mbSetForeground = 0x00010000
	mbTopmost       = 0x00040000

	cfUnicodeText = 13
	gmemMoveable  = 0x0002
)

const boxTitle = "Overdue invoices"

func messageBox(text string, icon uintptr) {
	t, err := syscall.UTF16PtrFromString(text)
	if err != nil {
		return
	}
	title, _ := syscall.UTF16PtrFromString(boxTitle)
	procMessageBoxW.Call(0, uintptr(unsafe.Pointer(t)), uintptr(unsafe.Pointer(title)), mbOK|icon|mbSetForeground|mbTopmost)
}

// copyToClipboard puts text on the clipboard. It reports whether that
// worked, so the message box never claims a copy that did not happen.
func copyToClipboard(text string) bool {
	u, err := syscall.UTF16FromString(text)
	if err != nil {
		return false
	}
	if r, _, _ := procOpenClipboard.Call(0); r == 0 {
		return false
	}
	defer procCloseClipboard.Call()
	if r, _, _ := procEmptyClipboard.Call(); r == 0 {
		return false
	}
	size := uintptr(len(u) * 2)
	h, _, _ := procGlobalAlloc.Call(gmemMoveable, size)
	if h == 0 {
		return false
	}
	p, _, _ := procGlobalLock.Call(h)
	if p == 0 {
		procGlobalFree.Call(h)
		return false
	}
	procRtlMoveMemory.Call(p, uintptr(unsafe.Pointer(&u[0])), size)
	procGlobalUnlock.Call(h)
	if r, _, _ := procSetClipboardData.Call(cfUnicodeText, h); r == 0 {
		procGlobalFree.Call(h)
		return false
	}
	return true // the system owns the memory now
}

func showAddress(addr string) {
	messageBox(noBrowserText(addr, copyToClipboard(addr)), mbIconInfo)
}

func showError(text string) {
	messageBox(text, mbIconError)
}
