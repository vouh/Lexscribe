# Design System — Dashboard Development Guide

**Source:** extracted from the reference UI screenshots (Global Solutions web app).
**Use:** the shared visual language for all dashboards — Public site, Client, Worker and Admin — built in **Next.js + Tailwind CSS + shadcn/ui**.
**Note:** hex values are sampled from the screenshots (accurate to ±a few points). Fonts are best-match recommendations — swap for the licensed originals if the brand owns specific families.

---

## 1. Color Palette

### 1.1 Brand & ink
| Token | Hex | Use |
|---|---|---|
| `navy` / ink | `#1D224C` | Primary text, headings, logo, sidebar background, dark UI |
| `navy-soft` | `#3A3F63` | Secondary headings, strong body text |
| `muted` | `#66688F` | Secondary/body text, captions, placeholder (indigo-grey) |

### 1.2 Accents
| Token | Hex | Use |
|---|---|---|
| `amber` (primary action) | `#F0A401` | Primary CTAs, active nav indicator, key highlights |
| `amber-hover` | `#D68F00` | Hover/pressed state of amber |
| `terracotta` (accent) | `#B8432A` | Eyebrow labels, underlines, links of note, decorative |
| `coral` | `#D96751` | Bright highlight / illustration accent |
| `violet` | `#5C4FC5` | Secondary accent, info, small decorative marks (paper planes) |
| `teal` | `#0A6E88` | Tertiary accent, data viz, illustration |
| `green` (success) | `#3E9B6E` | Approved / verified / success states, checkmarks |
| `sky` | `#A8DBF7` | Soft info backgrounds, subtle tints |

### 1.3 Surfaces & lines
| Token | Hex | Use |
|---|---|---|
| `bg` | `#FEFAF4` | Page background (warm white) |
| `surface` | `#FFFFFF` | Cards, panels, inputs |
| `cream` | `#FFF1DA` | Hero panels, icon tiles, highlighted blocks |
| `cream-2` | `#F6E4C4` | Deeper cream, hover on cream, dividers on cream |
| `border` | `#EADFD0` | Warm hairline borders, card outlines |
| `border-neutral` | `#E6E3DC` | Neutral dividers, table row lines |

### 1.4 Status (dashboards)
| Token | Hex | Tinted bg (12%) |
|---|---|---|
| success | `#3E9B6E` | `#E7F3EC` |
| warning | `#F0A401` | `#FDF1D9` |
| error | `#C0392B` | `#F7E6E3` |
| info | `#5C4FC5` | `#ECEAF8` |

### 1.5 CSS custom properties
```css
:root{
  /* ink */
  --navy:#1D224C; --navy-soft:#3A3F63; --muted:#66688F;
  /* accents */
  --amber:#F0A401; --amber-hover:#D68F00;
  --terracotta:#B8432A; --coral:#D96751;
  --violet:#5C4FC5; --teal:#0A6E88; --green:#3E9B6E; --sky:#A8DBF7;
  /* surfaces */
  --bg:#FEFAF4; --surface:#FFFFFF;
  --cream:#FFF1DA; --cream-2:#F6E4C4;
  --border:#EADFD0; --border-neutral:#E6E3DC;
  /* status */
  --success:#3E9B6E; --warning:#F0A401; --error:#C0392B; --info:#5C4FC5;
  /* text-on-dark */
  --on-navy:#F3F1EC; --on-navy-muted:#A9ADC9;
}
```

---

## 2. Typography

Two families: a **display serif** for headings and a **humanist sans** for UI/body. A monospace is used for IDs, timestamps and transcript codes.

| Role | Family (recommended) | Fallback |
|---|---|---|
| Display / headings | **Fraunces** or **Playfair Display** (serif) | Georgia, serif |
| UI / body | **Mulish** or **Nunito Sans** (sans) | system-ui, sans-serif |
| Mono | **IBM Plex Mono** / **JetBrains Mono** | ui-monospace, monospace |

### 2.1 Eyebrow / label style
Uppercase, bold, letter-spaced, terracotta — e.g. "READY WHEN YOU ARE", "CATEGORY".
```css
.eyebrow{font-family:Mulish,sans-serif;font-weight:700;font-size:12px;
  letter-spacing:.12em;text-transform:uppercase;color:var(--terracotta);}
```

### 2.2 Type scale (desktop)
| Token | Size / line-height | Weight | Family |
|---|---|---|---|
| display | 48 / 56 | 700 | serif |
| h1 | 34 / 40 | 700 | serif |
| h2 | 26 / 32 | 600 | serif |
| h3 | 20 / 28 | 600 | sans |
| body-lg | 18 / 28 | 400 | sans |
| body | 15 / 24 | 400 | sans |
| small | 13 / 20 | 500 | sans |
| caption | 12 / 16 | 500 | sans |

Headings use `--navy`; body uses `--navy-soft`; secondary text uses `--muted`.

---

## 3. Spacing, radius, elevation

**Spacing scale (px):** `4 · 8 · 12 · 16 · 24 · 32 · 48 · 64` — base unit 4, default gap 16, section padding 24–32.

**Radius:**
```css
--radius-pill:999px;   /* circular icon buttons, play button */
--radius-btn:10px;     /* standard buttons, inputs */
--radius-card:16px;    /* cards, panels */
--radius-tile:14px;    /* icon tiles */
```

**Elevation (soft, warm-tinted):**
```css
--shadow-sm:0 1px 3px rgba(29,34,76,.06);
--shadow-card:0 2px 10px rgba(29,34,76,.06);
--shadow-pop:0 8px 24px rgba(29,34,76,.10);
```

---

## 4. Core components

### 4.1 Buttons
- **Primary:** `--amber` background, `--navy` text, `--radius-btn`, 600 weight, arrow icon optional. Hover → `--amber-hover`.
- **Secondary:** `--surface` background, `--navy` text, `1px solid --border`. Hover → `--cream`.
- **Ghost / link:** `--terracotta` text, no fill, underline on hover.
- **Icon button:** circular (`--radius-pill`), used for play/media controls (coral/amber fill, white glyph).

```css
.btn-primary{background:var(--amber);color:var(--navy);font-weight:600;
  border-radius:var(--radius-btn);padding:12px 20px;}
.btn-primary:hover{background:var(--amber-hover);}
```

### 4.2 Cards
White surface, `--radius-card`, `--shadow-card`, optional `1px solid --border`. Internal padding 20–24. Feature cards lead with a cream icon tile.

### 4.3 Icon tiles
Cream (`--cream`) rounded square (`--radius-tile`), 40–48px, holding a navy/terracotta line icon. Used in feature rows and empty states.

### 4.4 Forms & inputs
- Input: `--surface` bg, `1px solid --border`, `--radius-btn`, 12px padding, `--navy` text, `--muted` placeholder.
- Focus: `2px` ring in `--violet` at 40% + border `--violet`.
- Error: border `--error`, helper text `--error`, tinted bg `#F7E6E3`.
- Labels: `small` size, 600, `--navy-soft`.

### 4.5 Status badges
Pill, tinted background + solid text in the status color:
```css
.badge-success{background:#E7F3EC;color:#2F7B55;border-radius:999px;padding:3px 10px;font-size:12px;font-weight:600;}
/* warning / error / info follow the same pattern with their tokens */
```

---

## 5. Dashboard layout (Client · Worker · Admin)

- **Sidebar:** `--navy` background, `--on-navy` text, `--on-navy-muted` for inactive items. Active item: `--amber` left indicator bar + lighter row. Logo at top.
- **Top bar:** `--surface` background, `1px solid --border` bottom, page title in `h3`, user menu + notifications on the right.
- **Content area:** `--bg` (warm white) background, cards in `--surface`, generous 24–32 padding.
- **Tables:** header row on `--cream` or neutral `#F6F4EF`, navy header text; rows separated by `--border-neutral`; zebra optional with `#FBF8F2`; row hover `--cream` at 50%.
- **KPI / stat tiles:** white card, big number in serif `h1` navy, label in `caption` muted, trend arrow in `--green`/`--error`.
- **Charts:** series order → `violet → teal → amber → terracotta → green`; grid lines `--border-neutral`; never rely on color alone (add labels/patterns).

### 5.1 Required UI states (every list/table/panel)
- **Empty:** cream icon tile + one-line explanation + primary action.
- **Loading:** skeletons in `#F1EDE6`, not spinners, for content blocks.
- **Error:** inline card, `--error` accent, retry action.
- **Success/toast:** `--green` accent, auto-dismiss, bottom-right.

---

## 6. Tailwind theme extension

```js
// tailwind.config.js → theme.extend
colors:{
  navy:'#1D224C', 'navy-soft':'#3A3F63', muted:'#66688F',
  amber:'#F0A401','amber-hover':'#D68F00',
  terracotta:'#B8432A', coral:'#D96751',
  violet:'#5C4FC5', teal:'#0A6E88', green:'#3E9B6E', sky:'#A8DBF7',
  bg:'#FEFAF4', surface:'#FFFFFF', cream:'#FFF1DA','cream-2':'#F6E4C4',
  border:'#EADFD0','border-neutral':'#E6E3DC',
  success:'#3E9B6E', warning:'#F0A401', error:'#C0392B', info:'#5C4FC5',
},
borderRadius:{ pill:'999px', btn:'10px', card:'16px', tile:'14px' },
boxShadow:{
  sm:'0 1px 3px rgba(29,34,76,.06)',
  card:'0 2px 10px rgba(29,34,76,.06)',
  pop:'0 8px 24px rgba(29,34,76,.10)',
},
fontFamily:{
  display:['Fraunces','Playfair Display','Georgia','serif'],
  sans:['Mulish','Nunito Sans','system-ui','sans-serif'],
  mono:['IBM Plex Mono','ui-monospace','monospace'],
},
```

---

## 7. Design principles (from the reference)

1. **Warm, editorial, trustworthy** — serif headings + warm-white/cream surfaces, not a cold SaaS grey.
2. **One loud action per view** — amber is reserved for the single primary action; everything else is quiet.
3. **Terracotta for voice, not volume** — eyebrows, underlines and small marks, never large fills.
4. **Soft elevation** — low, warm-tinted shadows; generous whitespace; rounded corners throughout.
5. **Navy anchors structure** — sidebars, headings and logo; it is the backbone, amber is the spark.
6. **Accessibility** — maintain ≥4.5:1 contrast for body text (navy/`--muted` on white pass; amber is a *background* for navy text, never navy-on-white-sized body text in amber).
