# 10. The barcode is drawn by our code and read by someone else's

Status: accepted with pull request 16.

Note, 8 December 2026: replaced by [record 33](0033-the-site-no-longer-tells-how-it-was-built.md). The site no longer tells how it was built.

Note, 5 December 2026: the QR code on the build receipt has its own encoder and the same kind of test. [Record 29](0029-the-build-receipt-is-at-the-foot-of-every-page-and-our-code-draws-its-qr-code.md) has it.

## Context

The design plan says every barcode on the site must scan. A barcode is drawn from the standard's patterns. The encoder holds 105 of them: a table of 103, one for each value from 0 to 102, plus one start pattern and one stop pattern. One wrong pattern draws bars that look right and don't scan.

## Decision

- The encoder is in the repo, about 80 lines, with the patterns it draws in it. No barcode package ships to the browser. The picture is plain SVG in the page.
- The tests don't trust the encoder to check itself. A separate barcode reader, `zxing-wasm`, scans what the encoder draws. It is installed for tests only.
- The tests scan every printable character and every possible check character, so all 103 entries in the table are covered. The start and the stop are in every barcode, so every scan covers those two.
- The bars for one commit ID are also compared with the barcode in the Phase 0 mock, which another tool made.

## What follows

- The page ships no JavaScript for the barcode.
- Each module is 2 whole pixels wide, with 10 modules of blank space on each side, and the picture is never scaled. Browser tests take a picture of the page and scan it at four screen setups.
- A second kind of barcode, such as the QR code on the receipt, will need its own encoder or a package, and the same kind of test.
