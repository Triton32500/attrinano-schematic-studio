# Domain docs

Single-context layout:

- `GLOSSARY.md` at the repository root is the single source of truth for domain terms. It contains definitions and distinctions only — no implementation details, no task lists.
- `docs/adr/NNNN-slug.md` records decisions that are hard to reverse, surprising without context, and the result of a real trade-off.

## Consumer rules

- Read `GLOSSARY.md` before naming types, functions, UI labels, tests, or tickets. Use its terms exactly.
- Read the ADRs touching the area you are about to change. Do not silently reverse an ADR; if friction is real, surface it with a new ADR that supersedes the old one.
- When a new domain term is resolved, add it to `GLOSSARY.md` in the same change that introduces it.
- ADR format: Context, Decision, Consequences, Alternatives considered.
