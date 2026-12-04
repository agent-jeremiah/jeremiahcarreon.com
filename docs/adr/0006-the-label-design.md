# 6. The site looks like shipping paperwork

Status: accepted on 2 December 2026.

## Context

The site must not look like a template or like the usual developer portfolio. It also has a lot of proof to show: the commit, the build time, the CI run, and who checked what.

Two directions were mocked in Phase 0. Direction A was a shipping label. Direction B was an engineering drawing sheet.

## Decision

I picked direction A, the label.

- I've spent years building software for a business that ships physical product.
- "Shipping" is also what engineers call getting software out the door.
- Almost no developer site looks like this.
- Every proof feature has a natural home on a label.

## What follows

- Every field holds real data. A value that can't be measured doesn't show.
- The build receipt is a shipping label. The tracking number is the commit. The routing code is the Cloudflare location that served the visitor.
- Every barcode scans and leads somewhere real.
- One signal color, orange, marks two things only: something a visitor can run, and something CI passed.
- Two type families, both self-hosted: Archivo and OCR B.
- Direction B was weaker on a phone, and it had no tie to shipping.

The plan and both mocks are in [design/](../design/plan.md).
