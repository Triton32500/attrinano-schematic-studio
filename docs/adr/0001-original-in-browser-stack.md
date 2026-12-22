# ADR-0001: Original, fully in-browser studio

**Status:** Accepted

## Context

The studio must be a complete schematic capture, netlist synthesis, and simulation workspace that is entirely AttriNano Devices IP, with no third-party application code and only the MIT license. It is distributed as a static site with no backend.

## Decision

Build the product as an original React + TypeScript + Vite single-page app. All schematic storage, netlist synthesis, publishing, and transient simulation happen in the browser. Simulation runs in a Web Worker so the UI stays responsive. There is no server, account system, or remote database.

## Consequences

- Static hosting (e.g. GitHub Pages) is sufficient; `dist/` is self-contained.
- Saved projects live in IndexedDB and published circuits/profile live in local storage, per browser.
- The simulation engine is ours to maintain; its scope is deliberately a compact transient MNA solver, not a full foundry-grade SPICE.

## Alternatives considered

- Bundling an external SPICE simulator compiled to WebAssembly: heavier, licence-sensitive, and unnecessary for interactive exploration.
- Server-side simulation: breaks offline/static deployment and adds operational surface.
