# 25. The resume PDF is the resume page, printed and read back

Status: proposed with the pull request that adds it. Its number is 25 because records 20 to 24 are in pull requests 37, 40, 42, 43, and 44.

## Context

The brief asks for the resume in four formats from one data file. Three were built. The PDF was not. I said the PDF is two pages, and that nothing gets cut.

A resume PDF is read by software before a person sees it. A PDF does not hold words. It holds letters at places on a page, and the reader puts the words back together from the gaps between the letters.

## Decision

- The PDF is the page at `/resume`, printed on US Letter by the same browser the tests use. The print step that makes the link preview picture makes it too. It is not kept in the repo.
- The page's own print styles decide how it looks on paper.
- Before the file is written, it is read back with Mozilla's pdf.js. If it is not two pages of US Letter, the print stops and writes neither file.
- On paper, letters are not kerned and the small labels are not spaced out. In the first prints, one kerned pair came back as "0 -to-1", and the labels came back as "RE S UM E" and "CO NTACT".
- On paper, the headings get a little more room between their words. They are set narrow, and two words nearly touched.
- The PDF carries tags that say what each part is, a list of its sections, and its language.
- Its properties are a title, the program that made it, and two dates. They name no person.
- The resume page lists the PDF first among its other formats, and the short version links to it. The text card does not. It lists the formats a terminal can show.
- pdf.js is one new package, for the print step and the tests. It asks for an optional drawing package with a program built for each kind of machine. Reading text needs none, so that package is left out.

## What follows

- A change to the data file changes the PDF along with the other three formats.
- A resume that grows past two pages stops the build. Then it is mine to cut words or to change the layout.
- The tests hold the PDF to the data file word for word. They hold it to the same patterns for a phone number, a street address, a postal code, and an email address as every text file on the site.
- The PDF differs from build to build, because it holds the time it was made. So does every page, in its build receipt.

## What it can't do

- The browser writes the site's typeface into the PDF as drawn shapes, each with a map back to letters. Words copy out and read back whole. Some older tools handle such typefaces poorly. Changing that needs another way to make the PDF, or other font files.
- The tests read the PDF with one reader. Another reader may put a word back differently.
- No test shows how a browser displays the PDF under the site's headers. The test browser downloads a PDF and does not show it. That is a check for the live site.
- It is US Letter only.
