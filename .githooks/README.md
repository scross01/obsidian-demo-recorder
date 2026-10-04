# Local git hooks (opt-in)

A pre-commit hook that runs `npm run lint` — fast, and it catches the error class
that historically blocked CI. Tests stay a push/PR-time gate (see
`.github/workflows/ci.yml`).

## Enabling it — and the trap

```bash
git config core.hooksPath .githooks
```

**Read this first:** `core.hooksPath` does not _add_ a hook directory, it
**replaces** the default `.git/hooks`. This checkout already has a `pre-commit`
and a `pre-push` in `.git/hooks/` — they are this project's plan-guard, and they
exist to keep `plans/` and `.impeccable/` local (see AGENTS.md). Pointing
`core.hooksPath` at `.githooks` disables both, silently.

So there are two honest options:

**A — keep the guard, append the lint call** (recommended if you already rely on
the guard):

```bash
printf '\n# opt-in lint hook (plan 008)\nnpm run lint\n' >> .git/hooks/pre-commit
```

**B — use the tracked hook and re-point the guard**: copy the guard into
`.githooks/`, then set `core.hooksPath`. Only sensible if you want the hook
version-controlled.

**C — no local hook at all.** CI (`.github/workflows/ci.yml`) runs the same
`npm run lint` on every push and pull request. The hook only saves you the trip
to the Actions tab.

To undo option B: `git config --unset core.hooksPath`.

## Why lint only

Running the suite pre-commit trains people to reach for `--no-verify`. The point
of a local hook is to catch the cheap, unambiguous failure before it reaches a
review; anything slower belongs to CI.
