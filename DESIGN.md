# LexScribe design

The fonts and colours the site uses. The live values are in `frontend/app/globals.css`; change them there and update this file. The wider design rules are in `docs/System_Design.md`.

## Fonts

| Use | Font | If it can't load | In code |
| --- | --- | --- | --- |
| Dashboard titles, card titles, logo name | **Fraunces** | Playfair Display, Georgia, serif | `font-display` |
| Everything else, including public site headings | **Mulish** | Nunito Sans, system font | `font-sans` (default) |
| Transcript samples, codes | **IBM Plex Mono** (400, 500) | System monospace | `font-mono` |

All three come from Google Fonts and are loaded in `frontend/app/layout.tsx`.

Outside the website:

| Where | Font |
| --- | --- |
| Emails | Mulish or the system font; Georgia for the title |
| Court transcripts (PDF, Word) | Courier New |
| Plain verbatim transcripts | Courier New, Times New Roman or Arial, chosen on the order |
| Invoices (PDF) | "Classic" is a serif (Charis SIL); "Modern" is a sans (Nimbus Sans) |

## Colours

"Same" means the dark theme keeps the light value. In code, `navy` is `bg-navy`, `text-navy`, `border-navy` and so on.

### Text

| Name | Light | Dark | Used for |
| --- | --- | --- | --- |
| `navy` | `#1d224c` | `#f3f1ec` | Headings and main text |
| `navy-soft` | `#3a3f63` | `#d6d9ea` | Body text |
| `navy-2` | `#262b5a` | Same | Dark panels, round initials |
| `muted` | `#66688f` | `#a3a8c9` | Labels, dates, small text |

### Accents

| Name | Light | Dark | Used for |
| --- | --- | --- | --- |
| `amber` | `#f0a401` | Same | Main buttons, selected options, scrollbars, logo mark |
| `amber-hover` | `#d68f00` | Same | Main button on hover |
| `terracotta` | `#b8432a` | `#d9694f` | Small capital headings above titles |
| `coral` | `#d96751` | Same | Sign out button, card accents |
| `violet` | `#5c4fc5` | `#a79cf5` | Links, focus ring |
| `teal` | `#0a6e88` | `#4fb6cc` | Extra category colour |
| `green` | `#3e9b6e` | `#5fbf8c` | Extra category colour |
| `sky` | `#a8dbf7` | Same | Not used at the moment |

### Backgrounds and lines

| Name | Light | Dark | Used for |
| --- | --- | --- | --- |
| `bg` | `#fefaf4` | `#11132a` | Page background |
| `surface` | `#ffffff` | `#1a1d38` | Cards, dialogs, inputs |
| `cream` | `#fff1da` | `#262a4c` | Hover, soft panels |
| `cream-2` | `#f6e4c4` | `#30355d` | Stronger soft panels |
| `line` | `#eadfd0` | `#343a63` | Borders |
| `line-neutral` | `#e6e3dc` | `#2b3054` | Lines between rows |
| `field` | `#7f82a3` | `#7a80ae` | Outlines of public form fields and outline buttons |
| `skeleton` | `#f1ede6` | `#222646` | Loading blocks, behind documents |

### Status

| Name | Light | Dark | Used for |
| --- | --- | --- | --- |
| `success` | `#3e9b6e` | Same | Success marks |
| `success-tint` | `#e7f3ec` | `#173a2b` | Success background |
| `success-ink` | `#2f7b55` | `#7fd3a6` | Success text |
| `warning` | `#f0a401` | Same | Warning marks |
| `warning-tint` | `#fdf1d9` | `#3c2e0c` | Warning background |
| `warning-ink` | `#9a6a00` | `#f5c451` | Warning text |
| `error` | `#c0392b` | `#f08a7b` | Errors, delete |
| `error-tint` | `#f7e6e3` | `#3d211d` | Error background |
| `info` | `#5c4fc5` | `#a79cf5` | Information |
| `info-tint` | `#eceaf8` | `#26244f` | Information background |

### On dark and amber

| Name | Light | Dark | Used for |
| --- | --- | --- | --- |
| `on-navy` | `#f3f1ec` | Same | Text on dark panels |
| `on-navy-muted` | `#a9adc9` | Same | Quiet text on dark panels |
| `sidebar` | `#1d224c` | `#0b0d1f` | Side menu |
| `on-accent` | `#1d224c` | Same | Text on amber |

### Charts (use in this order)

| Name | Light | Dark | Used for |
| --- | --- | --- | --- |
| `chart-1` | `#f2a600` | `#d28e05` | First series |
| `chart-2` | `#6a4ce2` | `#9887ef` | Second series |
| `chart-3` | `#f47230` | `#e76624` | Third series |
| `chart-4` | `#257de0` | `#338ced` | Fourth series |
| `chart-5` | `#00b894` | `#00a888` | Fifth series |

### Rules

- `navy` becomes cream in the dark theme, so never put `text-on-navy` on `bg-navy`: it can't be read. Use `bg-amber text-on-accent` for a selected option, or `bg-navy-2 text-on-navy` for a dark patch.
- On the public site, gold is for buttons, underlines and icons. Gold text only goes on navy.
- Status is never shown by colour alone. Always add a word.
- The gold overview cards keep dark text in both themes: `#1d224c`, with `#433c2c` for labels.

### Fixed colours

| Where | Colours |
| --- | --- |
| Google button | `#4285f4` `#34a853` `#fbbc05` `#ea4335` |
| Support chat bubbles | `#dcf8c6` with `#16352a` text; `#064e3b` with white text in the dark theme |
| Earnings card | `#1d224c` to `#2b3270` |
| Invoice accents | Signature `#b8892b`, Midnight `#d9a441`, Minimal `#16181d`, Chancery `#8a6a2f`, Emerald `#a98232` on `#12352d` |

## Logo

A set of scales (the Lucide `Scale` icon) in amber, beside **LexScribe** in the title font, with SOLUTIONS in small spaced capitals below. On invoices the scales take the template's accent colour. All other icons are from Lucide.

## Shape

| | Value |
| --- | --- |
| Buttons and inputs | 10px corners (`rounded-btn`) |
| Tiles | 14px (`rounded-tile`) |
| Cards and dialogs | 16px (`rounded-card`) |
| Public site buttons | 5px corners, 46px tall (`ls-primary`, `ls-outline`, `ls-secondary`) |
| Public site fields and cards | 6px and 12px (`ls-field`, `ls-panel`) |
| Status labels | Fully round (`rounded-pill`) |
| Shadows | `shadow-sm`, `shadow-card`, `shadow-pop` |
| Behind a dialog | Black at 60% with a 12px blur |
