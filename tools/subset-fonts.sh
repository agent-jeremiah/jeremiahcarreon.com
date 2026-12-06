#!/usr/bin/env bash
#
# Makes the font files the site serves.
#
#   tools/subset-fonts.sh
#
# The sources are the font files in docs/design/mocks/fonts. The outputs
# go to site/public/fonts and are committed, so a normal build needs none
# of this. Run it again only when the site needs a character or a weight
# that the files don't hold.
#
# What it changes:
#
#   Archivo  Keeps weights 400 to 900 and widths 62 to 100, which is the
#            range the design uses. Keeps only the characters listed
#            below. 90 KB becomes about 33 KB.
#   OCR B    Keeps only the characters listed below, and repacks it as
#            WOFF2.
#   Inter    Keeps weights 400 to 600 and the characters listed below.
#   Sora     Keeps weights 600 to 800 and the characters listed below.
#
# Both licences allow changed copies. The licence files sit next to the
# outputs.

set -euo pipefail

here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
sources="$here/../docs/design/mocks/fonts"
out="$here/../site/public/fonts"

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

python3 -m venv "$work/env"
"$work/env/bin/pip" install --quiet fonttools==4.69.1 brotli==1.2.1

# Basic Latin, the non-breaking space, the em dash, and the bullet. The
# resume uses the em dash. A test reads this line and fails if the resume
# ever uses a character that is not on it.
characters='U+0020-007E,U+00A0,U+2014,U+2022'

"$work/env/bin/fonttools" varLib.instancer --quiet --no-recalc-timestamp \
  "$sources/archivo-latin-wdth-normal.woff2" wght=400:900 wdth=62:100 \
  --output "$work/archivo.ttf"
"$work/env/bin/pyftsubset" "$work/archivo.ttf" \
  --unicodes="$characters" --flavor=woff2 --no-recalc-timestamp \
  --output-file="$out/archivo.woff2"

"$work/env/bin/pyftsubset" "$sources/ocr-b.otf" \
  --unicodes="$characters" --flavor=woff2 --no-recalc-timestamp \
  --output-file="$out/ocr-b.woff2"

# The new look's two fonts, from Fontsource 5.3.0. Inter is the body, at
# weights 400 to 600. Sora is the headings, at 600 to 800.
"$work/env/bin/fonttools" varLib.instancer --quiet --no-recalc-timestamp \
  "$sources/inter-latin-wght-normal.woff2" wght=400:600 \
  --output "$work/inter.ttf"
"$work/env/bin/pyftsubset" "$work/inter.ttf" \
  --unicodes="$characters" --flavor=woff2 --no-recalc-timestamp \
  --output-file="$out/inter.woff2"

"$work/env/bin/fonttools" varLib.instancer --quiet --no-recalc-timestamp \
  "$sources/sora-latin-wght-normal.woff2" wght=600:800 \
  --output "$work/sora.ttf"
"$work/env/bin/pyftsubset" "$work/sora.ttf" \
  --unicodes="$characters" --flavor=woff2 --no-recalc-timestamp \
  --output-file="$out/sora.woff2"

cp "$sources/LICENSE-archivo.txt" "$sources/LICENSE-inter.txt" \
  "$sources/LICENSE-sora.txt" "$out/"

# The source's licence note ends by saying its font file is unmodified.
# That is not true of the copy made here, so the last line is replaced.
{
  sed '$d' "$sources/LICENSE-ocr-b.txt"
  echo "The file ocr-b.woff2 here is a changed copy of OCRB.otf from that package."
  echo "It keeps only the characters this site uses, and it is repacked as WOFF2."
} >"$out/LICENSE-ocr-b.txt"

cat >"$out/README.txt" <<'NOTE'
The two font files in this folder are changed copies, made by
tools/subset-fonts.sh in this site's repo.

archivo.woff2  From Archivo. Weights 400 to 900, widths 62 to 100, and
               only the characters this site uses: basic Latin, the em
               dash, and the bullet. Licence: LICENSE-archivo.txt.
ocr-b.woff2    From OCR B. The same characters, where OCR B has them,
               repacked as WOFF2. Licence: LICENSE-ocr-b.txt.
NOTE

ls -l "$out"
