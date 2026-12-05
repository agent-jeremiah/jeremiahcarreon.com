# Design plan

Status: direction A, the label, was picked on 2 December 2026. Two directions are mocked in `docs/design/mocks/`. This page plans the label. Direction B is kept at the end as the one not taken. All data on the mocks is sample data.

## The reference

Shipping paperwork: the carrier label, the GS1 logistic label, the packing list, and the inspection tag. The facts and their sources are in [reference.md](reference.md). The design takes five things from them.

- A label is a grid of zones. Heavy rules divide the zones. Each zone has a small uppercase field name and a large value.
- The order follows the GS1 label: free text at the top, fields in the middle, the barcode at the bottom.
- A code is printed twice: once for machines as a barcode, and once for people as text under it.
- The routing code is an airport code, as on a carrier label. Here it is the Cloudflare location that served the request.
- Paperwork records who did what. A packing list names who packed it. This site adds who checked it and who released it.

It copies no carrier. No brand colors, logos, or service marks.

## Palette

| Name | Hex | Use |
| --- | --- | --- |
| Label stock | `#FFFFFF` | Page and label background |
| Thermal black | `#0B0B0C` | Text, rules, reversed bars |
| Carbon gray | `#55564F` | Secondary text. 7.4 to 1 on stock |
| Liner gray | `#EEEEEA` | Shaded cells and command blocks |
| Soft rule | `#D5D5CF` | Row rules inside tables |
| Signal orange | `#D4380D` | The run button and inspection stamps. 4.8 to 1 on stock |

Signal orange marks two things only: something you can run, and something CI passed. It is never decoration. Focus rings and link hover are black.

## Type

Two families, self-hosted, both free to use, modify, and distribute.

- **Archivo**, variable in weight and width, under the SIL Open Font License. One family gives the heavy condensed capitals of a label and a normal-width face for reading. Thermal label printers ship with a bold condensed Helvetica clone, and this is the open stand-in for it.
  - Name and large values: width 62, weight 800 to 900, capitals.
  - Section headings: width 66, weight 800, sentence case.
  - Field names: width 88, weight 600, 11 px capitals, tracked.
  - Body: width 100, weight 400 to 500, 17 px.
- **OCR B** for commands, hashes, file names, and the text under barcodes. It is the face real labels use for that text. One weight, 18 KB before subsetting. Its source is released for use, change, and distribution without limitation. It has no ellipsis character, so code text is never cut short with one.

## Wireframes

Desktop. The hero is one label. Double lines are heavy rules.

```text
 jeremiahcarreon.com                      Resume   Verify   How this was built
+=============================================================================+
| FROM                    | ROLES                      | DOCUMENTS AND CONTACT |
| JEREMIAH                | SENIOR FULL-STACK ENGINEER | Resume (PDF)          |
| CARREON                 | FORWARD DEPLOYED ENGINEER  | Email address         |
| Southern California...  | AI OR SOLUTIONS ENGINEER   | Short version         |
+=============================================================================+
| SUMMARY                                                                     |
| I specialize in systems where mistakes cost real money. I build [claim 01], |
| [claim 02], [claim 03], and [claim 04]. Each claim links to its lab.        |
+=============================================================================+
| START A SERVICE WITH MY DEFAULTS                                            |
| curl ... "https://jeremiahcarreon.com/new/service/billing-api" | sh  [Run]  |
| Read it before you run it    Get the .tar.gz    Change the options   sha256 |
+=============================================================================+
| TRACKING NUMBER  |||||||| 4b825dc | SHIP DATE | WEIGHT | ROUTING | INSPECTED |
+=============================================================================+
  - - - - - - - - - - - - fold on a 1366 x 630 screen - - - - - - - - - - - -
  Packing list: billing-api                 Tool | Language | Cloud | Files
  No.  File                        Bytes  |  file viewer, any file opens here
  Skills you can inspect
  No.  Item  |  What it is  |  Inspect at        [Passed in CI]
  Packed by  |  Checked by  |  Released by
  ---------------------------------------------------------------------------
  [ build receipt: a 4 x 6 label ]   What each field means. Site links.
```

Phase 1 differs in two places. The run zone holds the text card, because the first one-liner ships in Phase 2a. There is no packing list yet.

```text
+=============================================================================+
| SEE THIS SITE AS PLAIN TEXT                                                 |
| curl https://jeremiahcarreon.com                                    [Run]   |
+=============================================================================+
| TRACKING NUMBER  |||||||| 4b82 5dc | SHIP DATE | WEIGHT | ROUTING | INSPECTED |
+=============================================================================+
  Skills you can inspect, with a row only where something can be inspected
  Packed by  |  Checked by  |  Released by
  ---------------------------------------------------------------------------
  [ build receipt: a 4 x 6 label ]   What each field means. Site links.
```

Phone. Zones stack. A recruiter gets name, roles, resume, and email on the first screen. The bar has one row, so it drops the site's name. Every page but the home page gets a link named Home in its place.

```text
 Resume   Verify   How this was built
+===============================+
| FROM                          |
| JEREMIAH                      |
| CARREON                       |
| Southern California...        |
+===============================+
| ROLES                         |
| SENIOR FULL-STACK ENGINEER    |
| FORWARD DEPLOYED ENGINEER     |
| AI OR SOLUTIONS ENGINEER      |
+===============================+
| DOCUMENTS AND CONTACT         |
| Resume (PDF)                  |
| Email address                 |
| Short version                 |
+===============================+
  - - - - fold on a phone - - - -
| SUMMARY ...                   |
+===============================+
| curl ...                      |
| [        Run it here        ] |
+===============================+
| |||||||||| 4b825dc  INSPECTED |
+===============================+
  Packing list, then skills as stacked rows
  Build receipt label, full width
```

## Principles

1. Every field holds real data. If a value can't be measured, the field doesn't render. The inspection stamp is drawn only when CI's results for this exact commit say every check passed.
2. Structure does the work: zones, rules, and type size. No textures, shadows, rounded corners, tape, or wear.
3. One signal color. It marks two things only: something you can run, and something CI passed.
4. One orchestrated motion, the scaffold run. Everything else moves only when the visitor acts. Reduced motion is honored.
5. The page reads with JavaScript off. The file list and every link are in the HTML.
6. Plain words. A field uses label language only where the mapping is true, like tracking number for the commit. Everywhere else it says what the thing is.
7. Every barcode scans. Each module is a whole number of pixels, two or more. The linear code keeps a quiet zone of 10 modules, and the QR code keeps 4. A test renders the page, measures both, and decodes each code.
8. The linear barcode carries the 7-character commit ID. The full 40 characters would need 475 modules, which is too wide for a label. The QR code carries the link.

## Checks

Against the avoid list:

| Avoid | This design |
| --- | --- |
| Black background with green or neon text | White background, black ink |
| Fake typing | None. The command is static, selectable text |
| Purple or blue gradients | No gradients |
| Glass panels | None |
| Rows of rounded cards with soft shadows | Square zones with rules. No shadows, no radius |
| Cream background, serif, terracotta accent | White stock, a grotesque, signal orange |
| Pill badges | Stamps are square and appear only for a passed check |
| Emoji as icons | None |
| Arrows on every link | None |
| All-caps labels above every heading | Capitals only on field names and values inside label zones. Headings are sentence case |

Would it look the same for any other developer? No. The fields are this site's own data: the commit, the edge location that served the request, the page weight, and who packed, checked, and released the change. The shipping reference comes from years of building software for a business that ships physical product.

Measured on the mocks:

- The whole hero label fits above the fold at 1440 x 760, 1366 x 630, and 1280 x 600. That is measured without the mock's review banner, which the real page won't have.
- No horizontal scroll at 320, 375, 768, or 1440.
- Each barcode and the QR code decode from a rendered screenshot, at desktop and phone widths.
- Module size and quiet zones pass the rules in principle 7 at 375, 768, and 1440.
- Every text and background pair passes WCAG AA contrast.

## Direction B, the drawing sheet

An engineering drawing: a sheet border with zones, a revision block, a parts list with numbered balloons, and a title block that says who drew it, who checked it, and who approved it. Fonts are Routed Gothic and a monospace face. The signal color is signature blue, `#1F3FD0`.

It maps well to the review record: drawn by the agent, checked by CI, approved by me. It is weaker on a phone, its thin lettering is harder to read at small sizes, and it has no tie to shipping.

## Open items

- Font weight. Archivo with both axes is 90 KB for Latin. Production needs a subset or static instances to keep the page under 200 KB.
- OCR B ships as OTF and TTF only. Production converts it to WOFF2.
- Stamp shapes. US defense inspection stamps use a circle for a partial approval and a square for a complete one. A small circle could mark each passed check and replace the repeated "Passed in CI" text.
- Routed Gothic has a reserved font name. Subsetting it for production means renaming it. This only matters if direction B wins.
