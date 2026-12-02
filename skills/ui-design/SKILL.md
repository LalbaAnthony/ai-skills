---
name: ui-design
description: Deliberate visual design for web interfaces, instead of the generic AI SaaS look. Before any code, a plan derived from the product (palette, typefaces, layout concept, radius, shadow and motion tokens), validated by the user unless the agent runs autonomously, then persisted in DESIGN.md and code tokens that every later page reuses. Bans unchosen defaults (purple and indigo gradients, gradient text, Inter or Roboto everywhere, pill badges, three identical feature cards, rounded-2xl and shadow-lg on everything, glassmorphism, emoji icons, marketing verbs, invented metrics) and their second-wave substitutes, applies craft rules for type, color, spacing, shadows, forms, tables and empty states, and ends with a self-review backed by a bundled scan script and contrast checker. Use when designing or redesigning a website, web app, landing page, dashboard or page, choosing a palette, typefaces or a theme, or creating a design system or DESIGN.md. Not for small edits that keep an existing look.
license: MIT
compatibility: Node.js 18 or later runs the bundled scan and contrast scripts. Without Node, the same searches and contrast computations are done by hand.
---

# UI design

An agent's default visual output converges on the statistical average of modern SaaS sites. That look is a known failure, not a neutral starting point. This skill makes every visible decision of a web interface deliberately, for this product: a direction derived from the product before any code, tokens that every page reuses, banned defaults and their second-wave substitutes, craft rules, and a review before delivery.

A rule is not a ban on a technique: a gradient, a serif or a dark theme can be right. What is banned is any default that nobody chose for this product.

## Scope

Design tasks on web interfaces (HTML, CSS and web frameworks): a new site, web app or page, a landing page, a dashboard, a redesign, restyle or new look, the choice of a palette, typefaces or theme, a design system or `DESIGN.md`.

Out of scope: edits to existing UI that keep its look (adding a field, fixing a component), native mobile and desktop apps, and reviewing an interface the agent did not produce in the task.

## Sources of truth

In order of precedence:

1. **The brief**: what the user explicitly asks for. A banned pattern the brief asks for is used and marked as intentional (see "Intentional exceptions").
2. **Brand guidelines**: colors, typefaces and logos supplied in the brief or in the project's brand files. They are explicit choices, even when they match a banned default, and are marked as intentional.
3. **The design system**: `DESIGN.md` at the project root, or an equivalent (a design tokens file, a documented theme, a design system package), with the code tokens it points to.
4. **The direction** set by the plan of this skill.

## Which mode applies

- **New direction**: no design system and no visual identity in the code (a new project), or the user asks for a redesign, a restyle or a new look. Follow "Plan a new direction".
- **Existing design system**: a `DESIGN.md` or an equivalent exists. Follow "Plan within a design system".
- **Implicit identity**: no design system, but the code already has a visual identity (colors, typefaces, radii or shadows hard-coded and reused). Follow "Extract an implicit identity", then "Plan within a design system".

## Validation

The plan comes before any markup or CSS. Then:

- **Interactive**: stop after the plan and wait for the user to validate or amend it. Write no file before that.
- **Autonomous**: the request says to proceed without asking, or nobody can answer (headless or non-interactive run, scheduled task, CI, sub-agent working for another agent). Print the plan, commit to it and follow it strictly.

## Plan a new direction

1. **Subject**: one sentence on what the product is, who uses it, and in what context.
2. **Source of identity**: the visual language, derived from the product's own world (its materials, artifacts, data, vocabulary, place of use), not from "modern UI".
3. **Palette**: 4 to 6 named colors with hex values and roles (background, surface, text, primary, accent, neutral), each justified in a few words. Neutrals follow P8; color scales follow P9.
4. **Typography**: one or two families, each with the reason for it, and a type scale (sizes, line heights, weights).
5. **Layout concept**: what the page leads with. It is the most characteristic element of this product, not a generic hero.
6. **Tone tokens**: density, corner radius per hierarchy level, shadow per elevation level (P12), motion policy (M3, M4).

Then review the plan against "Banned defaults" and "Second-wave trap". If any part reads like what an agent would produce for any similar page, revise it before presenting it.

Once validated, or committed to when autonomous, persist it (see "Persist the direction").

## Plan within a design system

Read the design system first and use only its tokens: never a color, typeface, radius, shadow or component outside it. Every new page reuses the same tokens as the previous ones.

The plan is reduced to:

1. **Subject**, as above.
2. **Layout concept**, as above.
3. **Tokens used**: the tokens that carry the page.
4. **Revision proposed**: the banned defaults found in the design system (an indigo primary, Inter everywhere, a uniform `rounded-2xl`...), each with the replacement proposed. Brand guidelines and the exceptions already recorded in `DESIGN.md` are left out. Omit this point when there is nothing to revise.

The banned defaults win over the design system, but a design system is never revised without a human:

- **Interactive**: if the user accepts the revision, revise `DESIGN.md` and the code tokens before building. If the user declines an item, record it under "Intentional exceptions" in `DESIGN.md`, so that it is not proposed again, and build with the existing token.
- **Autonomous**: build with the existing tokens, unchanged, and report the conflicts and the revision proposed in the review.

A token the task needs and the design system lacks (an error color, an elevation level) is added to `DESIGN.md` and to the code tokens, consistent with the existing scale, without waiting for validation, and reported in the review.

## Extract an implicit identity

1. Read the global stylesheets, the theme or framework configuration, and the most used components. Collect the values actually in use: colors, typefaces, type sizes and line heights, spacing, radii, shadows, durations and easings.
2. Turn the recurring values into tokens, unchanged. A value used once is not a token.
3. Present them in the plan, with the revision proposed (see "Plan within a design system"). Once validated, write `DESIGN.md` and the code tokens.
4. Existing files keep their hard-coded values: nothing outside the files of the task is rewritten to use the tokens.

## Persist the direction

- **`DESIGN.md`** at the project root, following `references/design-md-template.md`, in the language of the project's documentation (of the user's request when the project has none). When an equivalent file exists, it is updated instead, and no `DESIGN.md` is created.
- **Code tokens** in the project's own mechanism: CSS custom properties in the global stylesheet, the Tailwind theme (`@theme` in v4, `theme.extend` in v3), SCSS variables, a CSS-in-JS theme object. Without one, CSS custom properties in the global stylesheet. `DESIGN.md` names the file that holds them.
- **In sync**: a token added, changed or removed is changed in both, in the same task.
- **Tokens only**: components use tokens, never a raw color, size, radius, shadow or duration.

## Intentional exceptions

When the brief, the brand guidelines or a declined revision require a banned pattern, use it and mark it with a comment holding `ui-design-allow:`, the rule identifiers and the reason, in the comment syntax of the file, on the line itself or on the line above:

```css
/* ui-design-allow: C1 primary from the brand guidelines */
--color-primary: #6d28d9;
```

```html
<!-- ui-design-allow: L2 the brief asks for a beta badge -->
<span class="badge">Beta</span>
```

Exceptions at the design system level are also listed under "Intentional exceptions" in `DESIGN.md`. The scan script reports marked lines as allowed, not as candidates; a marker for a rule checked across the whole scan (M4, I2, X1, X2) allows it wherever it sits.

## Banned defaults

Banned unless the brief or the brand guidelines ask for them. Familiar navigation and conventions are fine: reinventing them for originality is not the goal. The goal is that nothing looks undecided.

### Color

- C1. No purple, violet or indigo as the primary color by default.
- C2. No purple-to-blue, violet-to-indigo or pink-to-purple gradients, on backgrounds, buttons or cards.
- C3. No gradient text on headings.
- C4. No colored box shadows or glow halos matching the accent.
- C5. No neon multi-color palettes: one dominant color, one accent, one neutral family. Anything else is justified or removed.
- C6. No colored left border bars on cards or blocks, and never one color per block.
- C7. No decorative status dots: a colored dot only for a real, defined state that is explained somewhere.
- C8. The accent color is a page-wide budget, not a per-component decoration.

### Typography

- T1. No Inter, Geist, Roboto, Arial or system-ui as the typeface for everything. Body text may use a neutral face only when a deliberate display face carries the identity.
- T2. No fallback to the next most common choice (Space Grotesk and the like) when avoiding T1: choose from the product's context.
- T3. No single word accented in a headline with italic, bold, color or gradient.
- T4. No tracked all-caps eyebrow label above every heading, and no label above content that does not need one.
- T5. No 01 / 02 / 03 numbering unless the content is a real sequence.
- T6. No `A · B · C` meta strings, no monospace for small labels by reflex, no `→` attached to every link.

### Layout

- L1. No stock page order: centered hero, pill badge, two buttons, logo row, three feature cards, testimonials, pricing, FAQ, CTA, footer.
- L2. No pill badge ("New", "Beta", "Now with AI") above the headline.
- L3. No row of three identical cards with a centered icon each.
- L4. No floating dashboard mockup in the hero, and no fake screenshot built from divs.

### Surfaces and components

- S1. No default shadcn/ui or Tailwind look shipped unmodified.
- S2. No uniform `rounded-2xl` or `rounded-3xl` on everything: radius varies with the hierarchy and is defined in tokens.
- S3. No identical `shadow-lg` or `rgba(0,0,0,.1)` shadow on every card.
- S4. Not everything in a card, and never cards inside cards. Group with whitespace, proximity, alignment and typography; use rows or tables for tabular content; reserve cards for objects that are independently actionable.
- S5. No reflexive glassmorphism (`backdrop-blur` panels) unless depth carries meaning.
- S6. No recurring class signature as a default: `indigo-500`, `indigo-600`, `slate-900`, `rounded-2xl`, `rounded-3xl`, `shadow-lg`, `p-6` on every card.

### Effects and motion

- M1. No aurora or mesh backgrounds, no radial bloom behind the hero, no glowing text as decoration.
- M2. In dark mode, depth comes from surface levels, contrast and typography, not from glow.
- M3. No identical fade-and-slide-up on every section, no bounce easing, no animated count-up statistics.
- M4. Motion only for one orchestrated moment or in response to a user action, and `prefers-reduced-motion` is respected.

### Icons

- I1. No emojis as icons, bullets, navigation items or section headers.
- I2. One consistent icon set, with a defined size and stroke weight. Lucide is not the default: choose it only when it fits.

### Copy and data

- W1. No generic marketing verbs: Empower, Unlock, Transform, Elevate, Supercharge, Seamless, Effortless.
- W2. No feature names in the two-noun "Seamless Integration" pattern.
- W3. Buttons name the action they perform ("Save changes", "Send the invoice"): never "Submit" or "OK" alone, and no "Get started" unless that is literally the action.
- W4. No invented metrics, ratings, user counts or testimonials. When real data is missing, use marked placeholders: `[METRIC]`, `[TESTIMONIAL]`.
- W5. No Jane Doe, John Smith or Acme Corp placeholder data in shipped output.
- W6. No em dashes as a stylistic tic in UI copy.

## Second-wave trap

Avoiding the patterns above tends to push into the next most probable cluster. These are equally banned unless the brief asks for them:

- X1. Warm editorial: cream background (around `#F4F1EA`), high-contrast serif display, terracotta or clay accent (around `#D97757`).
- X2. Dark signal: near-black background with a single acid-green or vermilion accent.
- X3. Broadsheet cosplay: hairline rules, zero border radius, dense newspaper columns on content that is not editorial.

If the plan lands on one of these without the brief asking for it, one default was swapped for another: revise.

## Craft rules

They apply always, whatever the mode.

### Typography and text

- P1. Long paragraphs are left-aligned, never centered. Centering is for a line or two at most.
- P2. Body text stays at regular weight. Bold is kept for what must stand out: when everything is bold, nothing stands out.
- P3. Headings have a tighter line height than body text: around 1.5 for body text, around 1.1 to 1.25 for large headings.
- P4. Labels, buttons, headings, navigation items and table headers are in sentence case, not title case.
- P5. Text of mixed sizes on one line is aligned on its baseline (`align-items: baseline`), not centered.
- P6. Stacked text (a title over a subtitle, a label over a value) is separated by about the height of the smaller text.
- P7. A heading has more space above it than below, so that it binds to the content it introduces.

### Color

- P8. No pure gray: neutrals are tinted slightly toward the dominant hue of the palette, or toward a temperature chosen in the plan. A blue tint only when the palette is cool.
- P9. Every shade of a color stays in its hue family: lightness and saturation build the scale. A shift of a few degrees is allowed at the light and dark ends, to avoid muddy or chalky tones; never a jump to another color.
- P10. Text on a colored background is a tinted shade of that background's hue, very dark or very light, not black or a neutral gray.
- P11. In dark mode, brand and accent colors are toned down (less saturation, adjusted lightness) compared with light mode.

### Surfaces and spacing

- P12. Shadows are layered: each elevation level combines a few small shadows (a tight one and a diffuse one), never one large blurred shadow. Each level is defined once, in the tokens.
- P13. Buttons, fields, chips and badges have more horizontal padding than vertical.
- P14. The line height of a button's text is about half the button's height: a 40 px button holds text with a 20 px line height, with a quarter of the height as vertical padding on each side.

### Actions and states

- P15. A destructive action (delete, remove, revoke) stays away from save and confirm: separated by distance or placed on the other side, never adjacent, never styled as the primary action.
- P16. Form fields have a visible label above them. A placeholder disappears when the user types: it is only an example of the expected value, never the label.
- P17. Every empty state has a call to action that leads out of it: create the first item, import, clear the filters.
- P18. On a landing page, the main call to action is clearly larger than any other button on the page, beyond what feels normal.

### Data

- P19. Numbers in tables are right-aligned with tabular figures (`font-variant-numeric: tabular-nums`) so that the digits line up, and their column header is aligned the same way.

## Review before delivery

Before delivering, review the files created or modified in the task:

1. **Banned patterns**: run the scan script on them (see "Scan script"). Confirm or dismiss each candidate against the code and the brief; fix each confirmed one, or justify it against the brief or the brand guidelines with an intentional exception. Then check by reading the rules the script does not cover.
2. **Tokens**: every color, typeface, size, radius, shadow and duration comes from the tokens of the plan or of the design system.
3. **Content**: no invented text, metric, rating or testimonial; missing data uses marked placeholders.
4. **Identity**: one sentence on what in this page could only belong to this product. If the answer is "nothing", the design is not done: go back to the plan.
5. **Accessibility basics**: the contrast of every text and background pair used, measured with the contrast script (4.5:1 for body text; 3:1 for large text, UI components and focus indicators); a visible focus state on every interactive element; semantic HTML; `prefers-reduced-motion` respected.
6. **Craft rules**: P1 to P19, for the elements written.

End the reply with this section, its heading in English and its content in the language of the conversation, with `path:line` where an item points to code:

```markdown
## ui-design review

- Banned patterns: none left. Justified: `src/styles/tokens.css:4` C1, primary from the brand guidelines.
- Tokens: all values from tokens. Added: `--color-danger`, for form errors.
- Content: placeholders left: `[METRIC]` in `src/pages/index.astro:52`.
- Only this product: the timetable grid, drawn like the printed sheets posted in the depots, leads the page.
- Accessibility: body text 11.2:1, muted text 5.1:1, primary button 4.8:1; focus ring on every control; reduced motion handled in `src/styles/motion.css:3`.
- Design system conflicts: none.
```

The last item applies in autonomous mode only, with the conflicts left in the design system and the revision proposed.

## Scan script

`scripts/scan.mjs` finds candidates for the rules in web source files. Run it with Node from the project root, on the files created or modified in the task, giving its path inside this skill's directory:

```bash
node <skill-directory>/scripts/scan.mjs <path>...
```

Paths are files or directories. A directory is walked recursively, skipping dependencies, build output, hidden folders, tests, stories and minified files; a file named explicitly is always scanned. Supported files: stylesheets (`.css`, `.scss`, `.sass`, `.less`...), markup and components (`.html`, `.vue`, `.svelte`, `.astro`, `.jsx`, `.tsx`, `.mdx`, `.php`, `.twig`, `.njk`...), and scripts (`.js`, `.ts`...). It prints JSON and never writes:

- `candidates`: `rule` (identifier above), `check`, `file`, `line`, `match`, `text` (the source line).
- `allowed`: candidates on lines marked with `ui-design-allow:`, with the `reason` of the marker.
- `summary`: candidates per rule.
- `warnings`: files not scanned (unsupported type, over 1 MB, unreadable).

A candidate is not a verdict: the script reads lines and simple declaration blocks with patterns, without rendering. Each candidate is confirmed or dismissed against the code and the brief. Checks across the whole scan (M3 `repeated-reveal`, M4, I2, X1, X2) depend on what was scanned: run them on the whole set of files of the task in one call.

| Rule | Checks |
| --- | --- |
| C1, C2, C3, C4, C6 | `purple-color`, `purple-gradient`, `gradient-text`, `colored-shadow`, `left-border-bar` |
| T1, T2, T4, T5, T6 | `default-font`, `fallback-font`, `eyebrow-label`, `zero-padded-number`, `meta-separator`, `arrow`, `mono-label` |
| L2 | `pill-badge` |
| S2, S3, S5, S6 | `radius-signature`, `default-shadow`, `glassmorphism`, `class-signature` |
| M1, M3, M4 | `glow-or-bloom`, `bounce-easing`, `count-up`, `repeated-reveal`, `reduced-motion` |
| I1, I2 | `emoji`, `mixed-icon-sets`, `lucide-default` |
| W1, W3, W4, W5, W6 | `marketing-verb`, `generic-label`, `invented-metric`, `placeholder-name`, `em-dash` |
| X1, X2, X3 | `warm-editorial`, `dark-signal`, `newspaper-columns` |
| P1, P2, P3, P4, P8, P10, P13, P16, P19 | `centered-paragraph`, `bold-body`, `loose-heading`, `title-case`, `pure-gray`, `black-on-color`, `tall-padding`, `placeholder-label`, `unaligned-number` |

Checked by reading only: C5, C7, C8, T3, L1, L3, L4, S1, S4, M2, W2, P5, P6, P7, P9, P11, P12, P14, P15, P17, P18.

## Contrast script

`scripts/contrast.mjs` measures WCAG 2 contrast ratios, so that the review states measured values, not estimates:

```bash
node <skill-directory>/scripts/contrast.mjs "#1d2b36" "#eef2f1" "#ffffff" "#1f5f8b"
```

Colors come in foreground and background pairs: hex (with or without `#`), `rgb()`, `hsl()`, `oklch()`, `black`, `white`. Quote them: an unquoted `#` starts a comment in most shells. A translucent foreground is composited over its background, which must be opaque. For each pair, the JSON output gives `ratio`, truncated to two decimals and never rounded up, and the thresholds it meets: `normalText` (AA 4.5, AAA 7), `largeText` (AA 3, AAA 4.5) and `nonText` (3, for UI components and focus indicators).
