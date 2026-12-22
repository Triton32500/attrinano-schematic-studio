# AttriNano Schematic Studio — agent guide

Browser schematic capture, netlist synthesis, and transient simulation workspace. React + TypeScript + Vite, no backend.

## Commands

- `npm run dev` — local dev server
- `npm run typecheck` — strict TypeScript check
- `npm test` — Vitest suite
- `npm run build` — typecheck, production build, static-host postbuild

## Orientation

- Domain vocabulary: `GLOSSARY.md` (read before naming anything or writing tests).
- Architectural decisions: `docs/adr/`.
- Workflow configuration: `docs/agents/`.
- Source map: `src/model` (domain types + component catalog), `src/render` (canvas drawing), `src/netlist` (net extraction + SPICE/Spectre export), `src/sim` (transient engine), `src/worker` (worker adapter), `src/editor` (document state + persistence), `src/ui` (React panels and views), `src/data` (built-in AttriNano examples + index), `src/theme` + `src/styles` (themes).

## Rules

- Everything shipped is original work owned by AttriNano Devices; the only license referenced is MIT.
- Keep modules deep: put logic behind the documented module interfaces and test through those interfaces, not internals.
- Never leave compiled `.js` next to `.ts`/`.tsx` sources; TypeScript is type-check only.
- When changing a domain term or a hard-to-reverse decision, update `GLOSSARY.md` or add an ADR in the same change.

## Agent skills

### Issue tracker

Work items live as local markdown under `.scratch/schematic-studio/` (untracked scratch space). See `docs/agents/issue-tracker.md`.

### Domain docs

Single context: `GLOSSARY.md` at the root and decisions in `docs/adr/`. See `docs/agents/domain.md`.
