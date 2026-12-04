# Reference: shipping paperwork

What the label direction borrows from real shipping paperwork, and where each fact was read. Gathered on 2 December 2026.

## GS1 logistic label

- A label has three building blocks, top to bottom. The top holds free text and graphics, such as FROM and TO. The middle holds text with data titles. The bottom holds the barcodes, with the same data printed below each one for people. Only the bottom block is required.
- Data titles are printed in uppercase.
- Text is at least 3 mm high.
- A barcode has a quiet zone of at least 10 modules on each side. Centering the barcode helps keep it.
- Standard sizes are A6 (105 x 148 mm) or 4 x 6 in.
- For text, GS1 prefers OCR-B or a plain sans serif, and advises against bold, italic, light, or narrow versions.

Sources: [GS1 Logistic Label Guideline](https://ref.gs1.org/guidelines/logistic-label), release 1.3, sections 2.2 and 6. [GS1 General Specifications](https://ref.gs1.org/standards/genspecs/), sections 4.14 and 6.6.

## Carrier labels

- USPS: a full-width service banner in bold uppercase sans serif, set between rules. The barcode gets its own segment with a heavy bar above and below, and its digits are printed in groups of four. USPS calls 4 x 6 in the shipping industry standard.
- FedEx: the label carries a routing code and the destination airport code, such as EWR.

Sources: [USPS Parcel Labeling Guide](https://postalpro.usps.com/mnt/glusterfs/2024-04/Parcel%20Labeling%20Guide%203.4.2.pdf). [FedEx Ship Manager Server Developer Guide](https://www.fedex.com/us/developer/webhelp/fsms/2024/Docs/FedEx_Ship_Manager_Server_20.08_Developer_Guide_EU.pdf).

## Packing lists

- The header carries fields such as order number, date, ship date, and shipping method. The body is a line table of items and quantities.
- DD Form 1750, the US defense packing list, has a "Packed by" field, "Page _ of _ pages", and a signed certification at the foot.

Sources: [NetSuite packing slip fields](https://docs.oracle.com/en/cloud/saas/netsuite/ns-online-help/subsect_159584726832.html). [DD Form 1750](https://web.archive.org/web/20201016204327id_/https://www.esd.whs.mil/Portals/54/Documents/DD/forms/dd/dd1750.pdf).

## Inspection tags and stamps

- Stock inspection tags come as Accepted, Rejected, and Hold.
- US defense inspection stamps use a circle for partial approval and a square for complete approval.

Sources: [Uline inspection tags](https://www.uline.com/BL_3003/1-Part-Inspection-Tags). <https://www.acquisition.gov/dfarspgi/pgi-246.472-inspection-stamping.>

## Type on thermal labels

- The scalable font built into Zebra label printers is CG Triumvirate Bold Condensed, a Helvetica clone. Zebra's font E is OCR-B.

Sources: [Zebra ZPL font matrices](https://docs.zebra.com/us/en/printers/software/zpl-pg/c-zpl-font-barcodes-fonts-andbar-codes/r-zpl-font-barcodes-font-matrices.html). [Zebra font specifications](https://docs.zebra.com/us/en/printers/mobile/zq610-plus-zq620-plus-zq630-plus-user-guide/r-zq6x0plus-specifications/r-zq6x0plus-zpl-font-and-bar-code-specifications-and-commands.html).

## Barcodes on screens

- A Code 128 barcode is 11 modules per character plus 35. Seven characters need 112 modules. Forty need 475.
- On a screen, use two or more whole pixels per module, keep the 10-module quiet zone, and never use a lossy image format.
- A QR code needs a margin of 4 modules on every side. Error correction level M is the usual choice.

Sources: [Google ML Kit barcode scanning](https://developers.google.com/ml-kit/vision/barcode-scanning/android). [Motorola paper on barcodes shown on phone screens](https://taxcom-kassa.ru/upload/iblock/75d/x711dobar9e2f7x1mpn77yfdypd25l4g/Broshyura-Creating-quality-bar-codes-for-your-mobile-application-na-angliyskom.pdf). [QR code margin](https://www.qrcode.com/en/howto/code.html) and [error correction](https://www.qrcode.com/en/about/error_correction.html).

## OCR B, the font

- The package is OCR B 0.3.1 by Matthew Skala, built from Metafont code by Norbert Schwarz.
- The notice in the source reads: "Copyright 1995, 2010 Norbert Schwarz. You may freely use, modify, and/or distribute this file, without limitation."
- Skala's documentation says Schwarz first released it for non-commercial use only and later released it for unrestricted use and distribution. Skala makes no copyright claim of his own.

Source: <https://tsukurimashou.org/ocr.php.en>

## What the design takes

- Zones divided by heavy rules, with a small uppercase field name over a large value.
- The GS1 order: free text at the top, fields in the middle, the barcode at the bottom with its text below it.
- Heavy condensed capitals for the big values, as a thermal printer's built-in face prints them.
- OCR-B for code text, with long codes in groups of four.
- An airport code as the routing code. Here it is the Cloudflare location that served the request.
- A square stamp for a complete inspection.

## Where the design departs

- GS1 advises against bold and narrow type. The big values here are heavy and condensed anyway, because that is how carrier labels from thermal printers look. Code text follows GS1.
- On a real label the shipper is printed smaller than the receiver. Here the shipper is the biggest thing on the page, because a web page has no receiver to print.
- "Checked by" and "Released by" are this site's own fields. Only "Packed by" was found on a standard form.
- No carrier's colors, logos, or service marks are used.

## How these were checked

- Read twice, once by the research pass and again against saved copies: the GS1 Logistic Label Guideline points, and the OCR B notices inside the font package.
- Read once by the research pass: everything else.
- Not opened: the UPS labeling guide. UPS blocks automated readers. Nothing here relies on it.
