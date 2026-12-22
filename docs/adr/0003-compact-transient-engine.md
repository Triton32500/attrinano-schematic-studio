# ADR-0003: Compact transient engine with linearised MOS/diode/BJT models

**Status:** Accepted (amended: controlled sources, waveform sources, BJT support)

## Context

The Studio's Testbench must produce useful waveforms for small analog and mixed-signal teaching circuits without leaving the browser or shipping a large external simulator. The netlist formats also target real processes (SKY130, IHP SG13G2), so the engine must parse the flat SPICE we emit.

## Decision

Ship an original modified-nodal-analysis engine with backward-Euler companions for capacitors and inductors; independent sources supporting DC, SIN (with optional delay, damping, and degree phase), PULSE (both the Studio three-argument square-wave shorthand and the full SPICE delay/rise/fall/width/period form), PWL and EXP; linear controlled sources E (VCVS), G (VCCS), F (CCCS) and H (CCVS); ideal op-amps as voltage-controlled voltage sources; PN diodes linearised by Newton-style source stepping; and MOSFETs modelled as threshold-controlled channel conductances (fixed-point iteration per time step). Bipolar junction transistors (`Q…` and the exported `XQ…` lines) use the Ebers-Moll transport model with matched parameters (IS = 1e-15, BF = 100 for NPN, BF = 60 for PNP, BR = 1) and are Newton-linearised per time step; a PNP is solved as an NPN with terminal voltages negated. Device parameters for MOS/diode/BJT models in exported netlists are conventional foundry names; the in-browser engine uses its own simple reference thresholds instead of reading model cards.

Op-amps exported as `X… AN_OPAMP` are solved natively. The body of an `.subckt AN_OPAMP … .ends` definition is skipped while parsing so its internal `out`/`inp`/`inn` nodes cannot collide with circuit nodes; other `.subckt` bodies are read as flat elements so subcircuit-formatted exports remain simulatable.

## Consequences

- Transient runs are fast and deterministic for RC/RL/RLC networks, dividers, op-amp blocks, controlled-source networks, shaped-source testbenches, qualitative MOS switching/amplification, and NPN/PNP biasing and switching.
- Quantitative results for MOS/BJT circuits are indicative, not silicon-accurate (no Early effect, no parasitic capacitances, no base resistance). The engine never claims to replace a foundry simulator.
- Unsupported constructs in the flat netlist (custom subcircuit instances, switches, model cards) are ignored by the engine; a current-controlled source with an unknown controlling voltage source is rejected with a clear error.
- Time stepping is fixed-step backward Euler; there is no adaptive step control or LTE estimator. The step count is bounded (120–400 steps) so runs stay interactive.
- Any behaviour change is verified through the engine's `runTransient(netlist)` seam with analytic reference values (e.g. RC step reaches 63.2 % at one time constant; E/G/F/H controlled sources scale with their gains; PWL/EXP/PULSE waveforms match their defining expressions; an NPN stage biased through 100 kΩ from 2 V settles near 0.72 V base and 3.7 V collector).

## Alternatives considered

- WebAssembly port of an existing open-source simulator: rejected on licensing and bundle-size grounds.
- Algebraic DC-only solver: too limited; users expect step and sine waveforms.
