---
name: commit-message
description: Write a one-line Conventional Commits message for a diff, either one handed over in the input or the repository's pending changes, in the style of the recent history. Use when asked to write, suggest or generate a commit message or a commit subject, and when a script pipes a diff in and expects the message alone as output.
license: MIT
---

# Commit message

Write exactly one commit message for one set of changes, and output nothing else.

## Input

**A diff is provided** when the input already holds one, for example piped in by a script along with a line saying what it covers (staged changes, or the working tree when nothing is staged) and the repository's recent history. Describe that diff and nothing else. Run no command and open no file: the caller has already decided what the commit holds, and a script waiting for the message cannot answer a prompt.

**No diff is provided**: collect it from the repository. Take the staged changes when there are any, since they are what the commit will hold; otherwise the working tree against the last commit, untracked files included. Read the last ten commit subjects for the history.

Either way, ignore lockfiles and minified assets, which carry no intent. A diff may be cut short: describe what it shows and do not guess at the rest.

## Format

`type(scope): subject`

- **type**: one of `feat`, `fix`, `refactor`, `perf`, `docs`, `test`, `build`, `ci`, `chore`, `style`, `revert`, in lowercase.
- **scope**: optional, in parentheses, the area the change touches.
- **breaking change**: an exclamation mark right before the colon.
- **subject**: imperative mood ('add', not 'added' or 'adds'), no trailing period.
- The whole line is in English and at most 72 characters long.
- No double quotes anywhere in the message: quote names and values with single quotes.

## Type and scope

- The type states the purpose of the change, not its size: a bug fix that touches many files is still `fix`.
- When the change mixes several purposes, name the main one.
- When the recent history consistently uses scopes or a subject style, follow it: reuse its scope names for the same areas and its wording habits. The format above applies even when the history does not follow it.
- Without a usable history, take the scope from the main module or folder touched, or leave it out when the change is spread across the project.

## Output

One line: the message itself. No quotes around it, no code fence, no body, no explanation, no preamble such as 'Here is the message'.

Examples of complete outputs:

```text
feat(auth): add password reset by email
fix(api): return 404 when the order does not exist
refactor(shell)!: rename 'cshall' to 'cshsync'
```
