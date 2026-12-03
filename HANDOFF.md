# Handoff: fixing Swish lotties

Everything a Claude needs to fix and optimize Swish lotties is in the **`lottie-fix` skill**:

- `claude-skill/skills/lottie-fix/SKILL.md`: the standard a fix has to meet (it plays on both platforms, looks identical, comes in under 200 KB, and leaves the original untouched), plus setup and the step-by-step process.
- `references/recipes.md`: fixes by symptom (₹ and fonts, blend modes, strips, buttons, LED text, heavy images, size).
- `references/tools.md`: every tool in `fixes/`, and how to read lottie-check's JSON.
- `references/gotchas.md`: what has gone wrong before.

To install it in Claude Code, run these in Claude Code:

```
/plugin marketplace add arj00n/lottie-check
/plugin install lottie-fix@lottie-check
```

Then follow its setup step to clone this repo to `~/lottie-check` and run `./install.sh`.
