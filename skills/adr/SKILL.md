---
name: adr
description: Write Architecture Decision Records, one immutable file per decision in docs/adr/NNNN-slug.md, covering when one is due (an architecture change that redraws the system diagram, an arbitration by the project owner on a point the docs leave open or contradictory, technical or product, a deviation from the specifications or the design system) and when not, the template, the statuses, amending or superseding through a new ADR, and the propagation of the decision, in the same change, to the design doc, specifications, design system, API contract and test titles. Follows the format and language of the project's existing ADRs. Use when a task surfaces an architecture-level decision or an owner arbitration, when asked to write, record, amend or supersede an ADR or whether something warrants one, when editing anything under docs/adr/, and when a change makes the decision of an existing ADR inaccurate, including French phrasings such as "ADR", "décision d'architecture", "arbitrage", "écart au cahier des charges".
license: MIT
---

# ADR

An Architecture Decision Record captures one decision at the moment it is taken, and is then frozen. It answers a question no other file can: what was known, what else was on the table, and why this option won.

## ADRs and the design doc

The design doc is `ARCHITECTURE.md` or the project's equivalent. The two are complementary and must not drift into each other:

| | Design doc | ADR directory |
| --- | --- | --- |
| Tense | present: what is | past: what was decided, then |
| Scope | the whole system, coherent | one decision, isolated |
| Lifecycle | rewritten as the system changes | immutable once accepted |
| History | never | that is the point |

History is banned from the design doc because the ADRs hold it. A decision that changes the design updates both in the same change: the ADR records what was decided, and the design doc is rewritten to describe the new state as though it had always been that way. The design doc may link the ADR as the record; it never narrates the change and never holds a decision log.

When the project has no design doc and something must go there (the new state after an ADR, the rationale of a decision that is not an ADR), propose to create `ARCHITECTURE.md` and wait for the user's agreement. If the user declines, skip what would have gone there and say so in your reply.

## When an ADR is due

Write one when, and only when, one of these holds:

- The architecture diagram changes: someone drawing it would have to redraw it. A component, a datastore, or an external service or system the project depends on is added or removed (a library is not one); how the parts talk changes (protocol, sync to async, who owns what data); a constraint from outside (organization policy, platform limit, quota, compliance rule) forces the design to bend around it.
- The project owner arbitrates a point the docs leave open, ambiguous or contradictory, technical or product, UX, navigation and wording included.
- A deviation from the specifications or the design system (graphic charter, style guide) is accepted, even a small one.

Not for a bug fix that restores the documented behavior, and not for anything else that leaves the diagram unchanged and that nobody had to arbitrate: an endpoint or a screen within the specifications, a dependency bump, a refactor with no interface change, a naming or ergonomics choice, a default value, a configuration or file format, a CLI flag, an error-handling policy, a library picked over a near-identical one. Those are real decisions and their reasoning is worth keeping: it goes in the design doc as standing rationale, in the present tense, or in a code comment when the choice is counterintuitive.

The gate is strict on purpose. The common failure is not too few ADRs but too many: a directory of forty ADRs has no ADRs, and since they are immutable, nobody can tidy them away afterwards.

## Who decides, and when to write

- An owner arbitration or a deviation is the owner's decision: never settle it yourself. Ask with the options, their differentiators and tradeoffs. Keep the declined options and their reasons: they feed Alternatives considered.
- An architecture choice the task requires can be made by you, then recorded. The ADR's Context says it was made during the task, and why.
- In a project that already keeps ADRs, write the ADR unasked when the decision is unambiguously one of the three cases above, in the same change as the work.
- In a project without ADRs, propose the first one and wait for the user's agreement before creating the directory.
- When it is not clear-cut whether a decision warrants an ADR, ask, and do not write it meanwhile. One question costs a sentence; an ADR nobody asked for costs every future reader's attention, permanently.
- Never write a batch of ADRs unasked to document a project retrospectively.

## Before writing

- Locate the ADR directory: `docs/adr/` by default, or an existing one elsewhere (`doc/adr/`, `docs/decisions/`), used as is.
- Read the existing ADRs. Their format wins over this skill's: title line, header or status line, where relations to other ADRs are written, section names and order, language, presence of an index. The template, language and index rules below apply only to a new directory. The rules on scope, lifecycle and propagation always apply.
- Grep the directory for the requirement IDs and the topic, to find the ADRs the decision builds on, amends or supersedes.
- Next number: the highest number in the directory plus one.

## Files

- Path: `docs/adr/NNNN-kebab-case-title.md`, four digits zero-padded from `0001`, allocated in order, never renumbered, never reused. A number is a permanent address, cited from the design doc, from commit messages, from other ADRs.
- The title states the decision as a sentence, never the topic and never a question: `0007-store-sessions-in-redis.md`, "Store sessions in Redis", not `0007-session-storage.md`. Someone scanning the directory reads the decisions, not the agenda.
- The slug is always in English. The content is in English in a new directory; in an existing one, it follows the language of the existing ADRs, section headings included.
- `docs/adr/README.md` is the index: a table of number (linked to the file), title and status, updated in the same change as any new ADR or status change. In an existing directory that has no index, do not create one.

## Template

```markdown
# NNNN. <the decision, as a sentence>

- **Status**: accepted
- **Date**: YYYY-MM-DD
- **Amends**: [ADR NNNN](NNNN-title.md) (<what it changes>)
- **Supersedes**: [ADR NNNN](NNNN-title.md)

## Context

## Decision

## Consequences

## Alternatives considered
```

- `Amends` and `Supersedes` appear only when they apply. An ADR that builds on another without changing it cites it in the Context, not in the header.
- The date is the day the ADR is written and never changes.
- Typical length: 25 to 70 lines. Past about 150 lines it is several decisions wearing one number: split it.

### Context

- What forces a decision now: a conflict between constraints (a library default against the Content Security Policy), a requirement the specifications leave open (list the open points explicitly), an observation by the owner with a concrete example, what was already true.
- Enough that someone who was not there can weigh the options themselves, and no more. Facts, not the narrative of the meeting.
- The requirements and ADRs involved are cited inline in parentheses, ADRs with a link.
- Ends with "The decisions below are the project owner's." when they come from the owner's answers; for a choice made during a task, says so instead.

### Decision

- Normative bullets in the present tense, active voice. Optionally grouped under lead-in lines ending with a colon (`Architecture:`, `Data model:`, `Calculation rules:`), each followed by its bullets.
- Precise enough to be tested: file paths, configuration keys, tables, columns and constraints, routes, status and error codes (`409 account_not_investment`), migration numbers, the exact UI wording, sizes, thresholds, defaults.
- Each bullet cites its requirement IDs in parentheses when the project tracks requirements.
- Covers every edge case settled with the owner (archived, offline, empty, both fields filled), one bullet or one clause each.

### Consequences

- What the decision makes easy, what it makes hard, and what it commits the project to. The negative half is not optional: an ADR listing only benefits is an advertisement, and the downsides are what a future reader needs most.
- What follows and is not obvious from the decision: accepted limitations, work deferred, what the database or the API does not check and who does, operational effects (an installed PWA keeps the old manifest until it updates), codes removed, the API contract regenerated, the test that guards the decision, performance measured against the requirement.

### Alternatives considered

- One bullet per credible option, with the specific reason it lost when it is not obvious: "Postgres: another service to operate for a workload that fits in memory." Variants of the same option share a bullet.
- Includes the options offered to the owner and declined, and the prior behavior when the ADR changes it.
- Measurements that settled the choice go here.
- An option nobody seriously weighed does not belong here. When no alternative was weighed, leave the section out rather than invent one.

## Status and lifecycle

Statuses: `accepted`, `amended by`, `superseded by`. There is no `proposed` and no `rejected`: an ADR is written once the decision is taken, and a declined option is recorded in the Alternatives considered of the ADR that took the decision.

An accepted ADR is never edited again, except its status line, a typo or a dead link. Not to fix the reasoning, not to add what was learned, not to reflect how things turned out: the record is of what was decided then, with what was known then.

- Partial change: a new ADR carries `**Amends**: [ADR X](...) (<what>)` and holds the current rule for that part. In the amended ADR, only the status changes: `accepted, amended by [ADR NNNN](NNNN-title.md) (<what>)`. Several amendments are chained in order: `accepted, amended by [ADR 0012](...) (session lifetime), amended by [ADR 0019](...) (revocation)`.
- Full change: a new ADR carries `**Supersedes**: [ADR X](...)`. In the superseded ADR, `, superseded by [ADR NNNN](NNNN-title.md)` is appended to the status.
- The index shows the updated status in the same change.
- Never delete an ADR, superseded or not, and never renumber around it. The trail is the value: an option that keeps coming back is answered by pointing at the ADR that declined it.

## Propagation in the same change

An ADR never lands alone when it changes a rule written elsewhere. In the same change:

- Design doc: rewritten to describe the new state, as described in [ADRs and the design doc](#adrs-and-the-design-doc).
- Specifications: amend the requirement rows and the data model constraints, with `(ADR NNNN)` at the exact point concerned. A new specification section can delegate: "Detailed decisions in ADR NNNN."
- Design system: amend the rules concerned with `(ADR NNNN)`. When the project keeps a decision registry (subject, chosen with `(ADR NNNN)`, rejected), add or update its row; the rejected column mirrors the ADR's Alternatives considered.
- Other docs (calculation rules, deployment, development): cite the ADR where the rule or procedure is motivated.
- API contract (OpenAPI or equivalent): regenerate it when the contract changes. Route descriptions may cite the ADR.
- Tests: `describe` and `it` titles cite the ADR next to the requirement IDs: `describe('default account (ADR 0033)')`, `it('falls back to the first account (ADR 0033, AUTH-07)')`.
- No code comment explains an ADR decision: the explanation lives in the ADR.

Never commit on your own. When the user asks for a commit, the ADR lands in the same commit as its doc amendments, and as the code when the decision surfaced during implementation. The message follows the project's commit convention.

## Writing rules

- Each paragraph and each bullet on one line.
- Backticks for identifiers, paths, codes and values.
- Facts and measured numbers, no hedging, no future tense for what is decided.
- Run the project's Markdown formatter and documentation linters when it has them.

## Adopting ADRs in an existing project

Retrofitting an ADR for every past decision is fiction, and reads like it. When the user asks to adopt ADRs in a project that already exists:

- Write ADRs only for the architectural decisions still shaping the code, the ones people keep re-litigating, and ask the user which those are rather than deciding for them.
- Date them the day they are written, and say in the Context that the decision predates the record.
- Do not invent alternatives that were never weighed: leave the section out rather than fabricate a deliberation.

## Checklist

- [ ] The decision is one of the three cases; it came from the owner when it is an arbitration or a deviation.
- [ ] The existing ADRs' format and language are followed, or the template for a new directory.
- [ ] Number is the highest plus one, slug in English, title states the decision.
- [ ] Context lists the open points and says who decided; Decision is testable; Consequences include the downsides; Alternatives considered lists the declined options and the prior behavior.
- [ ] Amended or superseded ADRs have only their status line changed.
- [ ] The index is up to date, when the directory has one.
- [ ] Design doc, specifications, design system, other docs, API contract and test titles reflect and cite the ADR.
- [ ] The project's documentation formatter and linters pass.
