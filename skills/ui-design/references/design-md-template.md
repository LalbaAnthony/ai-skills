# DESIGN.md template

The structure of the `DESIGN.md` this skill writes at the project root. Headings and content are written in the language of the project's documentation; the structure stays the same. Every value is a token that exists in the code tokens file, under the same name. Sections that do not apply (no dark mode) are left out, not left empty.

```markdown
# Design system

Code tokens: `src/styles/tokens.css`. Every token below exists there under the same name; a change to one is made in both, in the same change.

## Subject

What the product is, who uses it, and in what context, in one sentence.

## Source of identity

The product's own world the visual language is derived from (materials, artifacts, data, vocabulary, place of use), and what it gives the interface.

## Palette

| Token | Value | Role | Why |
| --- | --- | --- | --- |
| `--color-background` | `#......` | Page background | ... |
| `--color-surface` | `#......` | Raised surfaces | ... |
| `--color-text` | `#......` | Body text | ... |
| `--color-primary` | `#......` | Primary actions | ... |
| `--color-accent` | `#......` | Accent, used sparingly | ... |
| `--color-neutral-*` | `#......` | Neutral scale | Tinted toward ... |

Scales: the shades of each color and the hue family they stay in. Accent budget: where the accent may appear on a page.

## Typography

| Family | Token | Use | Why |
| --- | --- | --- | --- |
| ... | `--font-display` | Headings | ... |
| ... | `--font-body` | Body text, UI | ... |

| Token | Size | Line height | Weight | Use |
| --- | --- | --- | --- | --- |
| `--text-display` | ... | ... | ... | Page title |
| `--text-body` | ... | ... | ... | Body text |
| `--text-small` | ... | ... | ... | Captions, metadata |

## Spacing and density

The spacing scale (`--space-*`) and the density of the interface (compact, regular, airy), with the reason.

## Radius

| Token | Value | Applies to |
| --- | --- | --- |
| `--radius-control` | ... | Buttons, fields |
| `--radius-surface` | ... | Panels, dialogs |

## Elevation

| Token | Value | Applies to |
| --- | --- | --- |
| `--shadow-raised` | layered shadows | ... |
| `--shadow-overlay` | layered shadows | Menus, dialogs |

## Motion

The motion policy: the one orchestrated moment, if any, the responses to user actions, durations and easings (`--duration-*`, `--ease-*`), and the behavior under `prefers-reduced-motion`.

## Icons

The icon set, its size and stroke weight, and why it fits.

## Dark mode

The surface levels, and how the brand and accent colors are toned down.

## Intentional exceptions

| Rule | What | Why |
| --- | --- | --- |
| C1 | `--color-primary` is violet | Brand guidelines |
| S2 | Rounded cards | Revision declined on 2026-05-12 |
```
