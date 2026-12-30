---
title: Never commit without an explicit user order
impact: HIGH
impactDescription: Prevents unauthorized commits in the project history
tags: git, commit, safety
---

## Never commit without an explicit user order

**Impact: HIGH (prevents unauthorized commits in the project history)**

The assistant must **never** create commits (`git commit`) on its own initiative. Committing happens
only under an **explicit order** from the user. **Either** of these counts as an explicit order:

1. **Invoking the `/commit` skill** (see [.claude/skills/commit/SKILL.md](../skills/commit/SKILL.md)).
2. A **trigger phrase** from the user, e.g.: "commit the changes", "make the commits", "puedes hacer
   los commits", "haz los commits no importa", "commitea los cambios".

Without authorization, when there are pending changes the assistant may **propose** the messages and
grouping, but must **not execute** any `git commit`. A `PreToolUse` hook in
[.claude/settings.json](../settings.json) is the last line of defense: it blocks any `git commit`
that lacks the authorization signal the `/commit` skill sets.

**Incorrect (committing on its own initiative after making a change):**

```text
User: "Fix the login bug."
Assistant: <edits the code> → git commit -m "fix login bug"   # ❌ nobody asked to commit
```

**Correct (propose without executing; commit only after the order):**

```text
User: "Fix the login bug."
Assistant: <edits the code> → "Done. Want me to commit it?"   # ✅ waits for the order

User: "Yes, commit the changes."   # ✅ explicit order → may commit (ideally via /commit)
```

Reference: [commit skill](../skills/commit/SKILL.md)
