---
name: Mega-Sena Analyzer
description: A statistical bulletin in petrol ink on paper, with the field of sixty as its signature.
colors:
  paper: "#fafbfc"
  sheet: "#ffffff"
  ink: "#131f25"
  soft: "#51616a"
  line: "#c5d0d4"
  edge: "#74858e"
  brand: "#096072"
  on-brand: "#ffffff"
  tint: "#e6f1f3"
  plate: "#096072"
  plate-soft: "#bcd5db"
  disc: "#ffffff"
  on-disc: "#0b3a45"
  veil: "rgb(0 0 0 / 0.3)"
  bad: "#b3261e"
typography:
  headline:
    fontFamily: "Archivo, system-ui, sans-serif"
    fontSize: "clamp(1.875rem, 1.4rem + 2.2vw, 2.875rem)"
    fontWeight: 600
    lineHeight: 1.08
    letterSpacing: "-0.01em"
  title:
    fontFamily: "Archivo, system-ui, sans-serif"
    fontSize: "1.375rem"
    fontWeight: 600
    lineHeight: 1.25
  subhead:
    fontFamily: "Archivo, system-ui, sans-serif"
    fontSize: "1.0625rem"
    fontWeight: 600
    lineHeight: 1.3
  figure:
    fontFamily: "Archivo, system-ui, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 600
    lineHeight: 1.3
    fontFeature: "\"tnum\" 1"
  lead:
    fontFamily: "system-ui, sans-serif"
    fontSize: "1.125rem"
    lineHeight: 1.55
  body:
    fontFamily: "system-ui, sans-serif"
    fontSize: "1rem"
    lineHeight: 1.6
  note:
    fontFamily: "system-ui, sans-serif"
    fontSize: "0.875rem"
rounded:
  block: "0.5rem"
  disc: "50%"
spacing:
  side: "1rem"
  inside: "1rem"
  section: "3rem"
components:
  button:
    backgroundColor: "{colors.brand}"
    textColor: "{colors.on-brand}"
    rounded: "{rounded.block}"
    height: "2.75rem"
  button-quiet:
    backgroundColor: "transparent"
    textColor: "{colors.brand}"
    rounded: "{rounded.block}"
    height: "2.75rem"
  field:
    backgroundColor: "{colors.plate}"
    textColor: "{colors.plate-soft}"
    rounded: "{rounded.block}"
  field-struck:
    backgroundColor: "{colors.disc}"
    textColor: "{colors.on-disc}"
    rounded: "{rounded.disc}"
  note:
    backgroundColor: "{colors.tint}"
    textColor: "{colors.ink}"
    rounded: "{rounded.block}"
---

# Design

All of it is in `src/styles.css`, about 290 lines. This page says why.

## Idea

A statistical bulletin. One ink, petrol, on a cool white page; hairlines instead of boxes; figures that line up. The reader comes for a fact, so the fact comes first: the result before its explanation, the number before its chart.

**The signature is the field of sixty:** the paper slip people fill in, ten numbers to a row, on a petrol plate, with the drawn numbers struck as white discs. A draw is always shown this way, never as six coloured balls. The same picture is the social card and, as six dots, the site's mark.

## Colour

Fifteen variables at the top of the stylesheet, each with its light and dark value in one `light-dark()`. Nothing else in the file names a colour.

| Variable | Light | Dark | For |
| --- | --- | --- | --- |
| `--paper` | `#fafbfc` | `#0e1316` | The page |
| `--sheet` | `#fff` | `#151c20` | Inputs, the phone menu |
| `--ink` | `#131f25` | `#eaeeef` | Text |
| `--soft` | `#51616a` | `#b4c0c6` | Labels, sources, notes |
| `--line` | `#c5d0d4` | `#2f3c43` | Hairlines |
| `--edge` | `#74858e` | `#71828a` | Edges of controls, 3:1 at least |
| `--brand` | `#096072` | `#62ced9` | Links, bars, the filled button |
| `--on-brand` | `#fff` | `#081a21` | Text on the filled button |
| `--tint` | `#e6f1f3` | `#182c31` | The note, the track of a bar |
| `--plate`, `--plate-soft`, `--disc` | `#096072`, `#bcd5db`, `#fff` | `#0b3a45`, `#a5c3ca`, `#eaeeef` | The field of sixty |
| `--on-disc` | `#0b3a45` | the same | A drawn number on its white disc |
| `--veil` | black at 30% | the same | Over the page behind the phone menu |
| `--bad` | `#b3261e` | `#ffb4ab` | An amount outside the limits, and nothing else |

Text has at least 4.5:1 against what is behind it, in both schemes. In the dark it also reaches about 60 by APCA, which judges light text on black more strictly than WCAG does. The scheme follows the system until the visitor picks one; picking the system's own colours again goes back to following it.

## Type

**Archivo**, 600 weight and a little condensed, for headings, the name of the site and large figures: 6.7 KB with only the characters they use. Everything else is the system's font, which costs nothing and is what each reader is used to. Tabular figures wherever numbers stand above one another.

The font shows from the first frame or not at all on that page (`font-display: optional`), so text never changes width under the reader. Headings have balanced lines, which depend on every word, so a heading shows once all of it has arrived. Three sizes of heading and no more: a page that needs a fourth needs another section.

## Layout

- One column up to 72rem, with 1rem at the sides; running text stops at 68 characters. Sections are 3rem apart.
- Two columns where there is room, equal or 5 to 6 beside the field. The number of columns never depends on how many things have arrived.
- A table answers to its own width, not the screen's: narrow, it puts the second fact of a cell on a line below; very narrow, it scrolls in its place.
- Rankings are read row by row, two to a row where there is room, so a number never sits far from its value.
- The header scrolls away. On a phone the six links open from "Menu", over the page.
- Everything is in rem: a phone with text at 200% gets the layout of a screen half as wide.

## Motion

A press is felt: a link or button dims at once, and a button shrinks to 97% over 160 ms. That is all. Menus and questions open instantly and links to a section jump, because someone who uses them often would only wait. With reduced motion, nothing moves and the dimming stays.

## Pieces (`src/ui.tsx`)

| Piece | Use |
| --- | --- |
| `Field` | A draw, or the numbers that a set of bets covers |
| `Facts` | A few figures with their names |
| `Table`, `DrawsTable` | Many rows with the same facts; the first column names the row |
| `Ranking` | The first ten by some measure, with bars from zero |
| `Columns`, `Profile` | A few bars with their values, or the shape of sixty with its ends marked |
| `Heat` | All sixty numbers, stronger the more often they came up |
| `Tiles`, `Links`, `Pager` | Ways to other pages |
| `Note`, `Source` | Nothing here predicts anything; where the data is from |

## Rules

- State shows in the element's own form (a struck disc, an underline) and in words, not only in colour.
- Every link in a row, tile or trail answers over 44 px on a phone. The numbers inside the field of sixty are the exception, and each has another way in.
- A chart always has its values in text beside it. Bars start at zero.
- No cards, shadows, gradients, pill buttons, coloured side stripes, labels above headings, icons beside headings, or anything that looks like a casino or a prediction.
- No text that explains the interface. If a control needs a sentence, change the control.
