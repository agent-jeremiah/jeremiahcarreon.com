// The shapes of what must stay private: a phone number, a street address,
// a postal code, and an email address. privacy.spec.ts holds every text
// file of the built site against them. resume-pdf.spec.ts holds the PDF
// against the same ones, so the two can't drift apart.
//
// These are general patterns only. No private value is written here.

// Ten digits grouped 3-3-4, with at least one space, dot, or dash between
// the groups, or brackets around the first group. Used on every file.
export const PHONE =
  /(?<!\d)(?:\(\d{3}\)\s?|\d{3}[\s.-])\d{3}[\s.-]?\d{4}(?!\d)|(?<!\d)\d{6}[\s.-]\d{4}(?!\d)/;

// Ten or eleven digits with nothing between them but spaces, dots, dashes,
// or brackets, wherever those fall. This also matches a CI run number or a
// run of digits in a commit ID, so it is used on the resume's own files
// only.
export const TEN_DIGITS = /(?<!\d)(?:\d[\s.()-]{0,3}){9,10}\d(?!\d)/;

// A number, one to three capitalized words, and a street word.
export const STREET =
  /\b\d{1,6} (?:[A-Z][A-Za-z]+ ){1,3}(?:Street|St|Road|Rd|Avenue|Ave|Boulevard|Blvd|Drive|Dr|Lane|Ln|Way|Court|Ct|Place|Pl|Highway|Hwy)\b/;

// A US ZIP code after a state's two letters, or one with its four extra
// digits. Five digits alone are too common to refuse.
export const POSTAL = /\b[A-Z]{2} \d{5}(?:-\d{4})?\b|(?<!\d)\d{5}-\d{4}(?!\d)/;

export const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
