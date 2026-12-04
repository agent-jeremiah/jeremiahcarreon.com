#!/usr/bin/env bash
#
# Makes the two font files the site serves.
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
#            range the design uses. Keeps basic Latin only. 90 KB becomes
#            about 33 KB.
#   OCR B    Keeps basic Latin only, and repacks it as WOFF2.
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

# Basic Latin, plus the non-breaking space.
characters='U+0020-007E,U+00A0'

"$work/env/bin/fonttools" varLib.instancer --quiet --no-recalc-timestamp \
  "$sources/archivo-latin-wdth-normal.woff2" wght=400:900 wdth=62:100 \
  --output "$work/archivo.ttf"
"$work/env/bin/pyftsubset" "$work/archivo.ttf" \
  --unicodes="$characters" --flavor=woff2 --no-recalc-timestamp \
  --output-file="$out/archivo.woff2"

"$work/env/bin/pyftsubset" "$sources/ocr-b.otf" \
  --unicodes="$characters" --flavor=woff2 --no-recalc-timestamp \
  --output-file="$out/ocr-b.woff2"

cp "$sources/LICENSE-archivo.txt" "$out/"

# The source's licence note ends by saying its font file is unmodified.
# That is not true of the copy made here, so the last line is replaced.
{
  sed '$d' "$sources/LICENSE-ocr-b.txt"
  echo "The file ocr-b.woff2 here is a changed copy of OCRB.otf from that package."
  echo "It keeps basic Latin only, and it is repacked as WOFF2."
} >"$out/LICENSE-ocr-b.txt"

cat >"$out/README.txt" <<'NOTE'
The two font files in this folder are changed copies, made by
tools/subset-fonts.sh in this site's repo.

archivo.woff2  From Archivo. Weights 400 to 900, widths 62 to 100, and
               basic Latin only. Licence: LICENSE-archivo.txt.
ocr-b.woff2    From OCR B. Basic Latin only, repacked as WOFF2.
               Licence: LICENSE-ocr-b.txt.
NOTE

ls -l "$out"
