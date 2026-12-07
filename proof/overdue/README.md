# Overdue invoices

An AI agent (Claude, made by Anthropic) wrote this program to Jeremiah Carreon's design, under his review.

## What it does

You give it the invoice list you export from your invoicing app. It finds the invoices that are past due. It shows you the list and the exact message it will send. When you press Send, it posts that message to your team chat in Slack, Microsoft Teams, or Discord.

Nothing leaves your computer until you press Send. The only other button that sends anything is "Send a test message", and it sends only a short test line.

## How to open it

It is one program file. There is nothing to install.

- **Windows:** double click `overdue-invoices.exe`.
- **Mac:** double click `overdue-invoices`.
- **Linux:** double click `overdue-invoices`, or run it from a terminal.

The program is not signed yet. Your computer may warn you that it comes from an unknown developer. Only open it if you got it from someone you trust.

Your web browser opens a setup page.

- **Windows:** no other window opens. If the setup page has not opened after 15 seconds, a message box shows its address and copies it, so you can paste it into your browser.
- **Mac and Linux:** a small window opens with some text in it. Keep it open while you use the page. Closing it stops the program. If the browser does not open by itself, the small window shows the address. Copy it into your browser.

## The four steps

1. **Pick your file.** Export your invoices as a CSV file. Its first line must name these columns: Invoice, Customer, Due date, Amount due. Other columns are fine and are not used. Dates can look like `2026-11-30` or `11/30/2026`. A date like `03/04/2026` is read month first, as March 4, and the page lists every date like that so you can check it. Amounts can look like `1234.50` or `$1,234.50`.
2. **Paste your chat address.** This is the webhook address from your chat app. In Slack it starts with `https://hooks.slack.com/services/`. In Discord it starts with `https://discord.com/api/webhooks/`. In Teams you make one with the Workflows app, using a "Send webhook alerts to a channel" workflow. Press "Send a test message" to check it.
3. **Check the list and the message.** An invoice is overdue when it is at least 1 day past its due date and still has money due. Rows with nothing due count as paid. Rows the program cannot read are listed with their line number and the reason.
4. **Send.** Press "Send the message". The program sends it, writes a line in its run log, and stops a few seconds later.

If you already sent the same list before, the program says so and asks before it sends it again.

The program also stops when you press "Quit the program", or after 15 minutes with no use.

## Where it saves things

It saves two files in a folder named `overdue-invoices` in your own settings folder:

- **Windows:** `%AppData%\overdue-invoices`
- **Mac:** `~/Library/Application Support/overdue-invoices`
- **Linux:** `~/.config/overdue-invoices`

The files are:

- `webhook.json` holds your chat address. On Mac and Linux only your user account can read it.
- `run-log.txt` has one line for each time the program tried to send: the time, how many invoices, a short code that names the list, and whether it worked.

Your invoice file is never saved. The program reads it, keeps it in memory, and forgets it when it stops.

To remove everything, delete that folder.

## What it never does

- It never sends anything until you press a send button.
- It never sends your invoice file anywhere. It sends only the message you saw on the page.
- It never shows your chat address in full again after you save it. It shows only the kind and the last 4 characters.
- It never writes your chat address to the run log or the small window.
- It never lets text from your invoice file mention people, make links, or change how the message looks. A customer named `@everyone` shows as those letters and pings no one.
- It never opens the setup page to other computers. Only your own browser on this computer can reach it, and only with a key that changes each time the program starts.
- It never follows a chat service that points it somewhere else.
- It never loads anything from another website. The page is built into the program.

## For developers

It is written in Go and uses only the standard library. The settings (the name, the column names, and how many days late counts as overdue) are in `settings.json`, which is built into the program.

```
go test ./...
go vet ./...
```

The four files are built like this. The Windows one adds `-H windowsgui`, so no console window opens with it.

```
CGO_ENABLED=0 GOOS=windows GOARCH=amd64 go build -trimpath -ldflags="-s -w -H windowsgui" -o overdue-invoices.exe
CGO_ENABLED=0 GOOS=darwin GOARCH=arm64 go build -trimpath -ldflags="-s -w" -o overdue-invoices-mac-apple-silicon
CGO_ENABLED=0 GOOS=darwin GOARCH=amd64 go build -trimpath -ldflags="-s -w" -o overdue-invoices-mac-intel
CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -trimpath -ldflags="-s -w" -o overdue-invoices-linux
```
