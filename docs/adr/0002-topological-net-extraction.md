# ADR-0002: Topological net extraction on a fixed grid

**Status:** Accepted

## Context

Wires are drawn on a 10-unit snap grid. Connectivity must be predictable when two wires cross, when a wire ends on another wire's interior (a T), or when an output port's pin sits on a wire segment. A schematic editor must not require a visible junction dot to connect a T.

## Decision

Net extraction is purely topological. Every grid point along each wire segment is unioned together with its neighbours; pins connect to the grid point they occupy. Two wires that cross at a coincident grid point are connected, and the renderer draws a junction dot there so the drawing never hides a connection. Ground and VSS rail elements name their net `0`; VDD rail elements name it `VDD`; otherwise Ports and Terminals supply names. Remaining nets are auto-named `N1`, `N2`, … . No-connect markers are ignored.

## Consequences

- T-junctions, pins placed mid-wire, four-way crossings, and ports sitting on wires connect, and every connected meeting point of three or more conductors shows a junction dot.
- Wires that cross at non-grid-aligned points do not connect; orthogonal routing on the grid is preferred and the pending wire snaps to grid.
- Black-box subcircuit hierarchy is out of scope; extraction operates on one schematic.

## Alternatives considered

- Endpoint-to-endpoint connectivity only: simpler, but surprising for T-junctions and mid-wire pins.
- Geometric intersection testing: more forgiving for non-orthogonal wires, but ambiguous for crossings and harder to explain.
