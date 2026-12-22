import { COMPONENT_DEFS } from "../model/catalog";
import { CompType, ComponentInstance, ExampleCircuit, Schematic, TextNote, Wire } from "../model/types";

/** Tiny authoring helpers so the reference schematics stay readable. */
function builder() {
  let seq = 0;
  const nextId = (p: string) => `${p}${++seq}`;
  const C = (
    type: CompType,
    name: string,
    x: number,
    y: number,
    opts: { value?: string; rot?: number } = {}
  ): ComponentInstance => ({
    id: nextId("c"),
    type,
    name,
    x,
    y,
    rotation: opts.rot ?? 0,
    value: opts.value ?? COMPONENT_DEFS[type].defaultValue,
  });
  const W = (...pts: [number, number][]): Wire => ({
    id: nextId("w"),
    points: pts.map(([x, y]) => ({ x, y })),
  });
  const T = (x: number, y: number, text: string): TextNote => ({ id: nextId("t"), x, y, text });
  return { C, W, T };
}

/* ------------------------------------------------------------------ */
/*  1. Common-source amplifier                                         */
/* ------------------------------------------------------------------ */

function buildCommonSource(): Schematic {
  const { C, W, T } = builder();
  return {
    components: [
      C("VDD", "", 330, 40),
      C("V", "VSUP", 110, 110, { value: "1.8" }),
      C("GND", "", 110, 200),
      C("R", "RD", 330, 110, { value: "20k", rot: 1 }),
      C("NMOS", "M1", 300, 240, { value: "W=20u L=1u" }),
      C("GND", "", 330, 330),
      C("VSIN", "VIN", 160, 290, { value: "SIN(0.6 0.1 1k)" }),
      C("GND", "", 160, 390),
      C("PORT", "VOUT", 460, 190),
    ],
    wires: [
      W([110, 60], [110, 40], [330, 40]),
      W([110, 160], [110, 200]),
      W([330, 40], [330, 70]),
      W([330, 150], [330, 190]),
      W([160, 240], [250, 240]),
      W([160, 340], [160, 390]),
      W([330, 290], [330, 330]),
      W([330, 190], [460, 190]),
    ],
    texts: [T(80, 470, "Common-source stage · VDD = 1.8 V · RD = 20 kΩ · W/L = 20 µ / 1 µ")],
  };
}

/* ------------------------------------------------------------------ */
/*  2. Two-stage Miller op-amp (block level)                           */
/* ------------------------------------------------------------------ */

function buildTwoStageOpamp(): Schematic {
  const { C, W, T } = builder();
  // Signal flows left to right. The feedback network sits above the amplifiers:
  // RG (to ground) and RF (to VOUT) meet at the inverting input of U2, while
  // CC bridges the buffer output and the final output.
  return {
    components: [
      C("OPAMP", "U1", 180, 220, { value: "A=1e5" }),
      C("OPAMP", "U2", 440, 220, { value: "A=1e5" }),
      C("VSIN", "VIN", 60, 280, { value: "SIN(0 0.5 1k)" }),
      C("GND", "", 60, 330),
      C("C", "CC", 360, 130, { value: "10p" }),
      C("R", "RF", 420, 80, { value: "50k" }),
      C("R", "RG", 240, 80, { value: "25k" }),
      C("GND", "", 200, 80),
      C("C", "CL", 540, 320, { value: "2p", rot: 1 }),
      C("GND", "", 540, 360),
      C("PORT", "VOUT", 620, 220),
    ],
    wires: [
      // input source to U1 non-inverting input
      W([60, 230], [100, 230], [100, 240], [140, 240]),
      // U1 unity-gain feedback: output to its own inverting input
      W([220, 220], [220, 160], [140, 160], [140, 200]),
      // buffered signal to U2 non-inverting input
      W([220, 220], [320, 220], [320, 240], [400, 240]),
      // summing node: U2 inverting input up to the feedback network
      W([400, 200], [360, 200], [360, 100]),
      // RG right pin to summing node; RG left pin sits on ground
      W([280, 80], [280, 100], [360, 100]),
      // RF left pin to summing node
      W([360, 100], [360, 80], [380, 80]),
      // RF right pin to VOUT (also CL top and the output port)
      W([460, 80], [540, 80], [540, 220]),
      W([480, 220], [620, 220]),
      W([540, 220], [540, 280]),
      // CC from the buffered node (CC.1 at x = 320) to VOUT (CC.2 at x = 400)
      W([320, 130], [320, 220]),
      W([400, 130], [540, 130]),
    ],
    texts: [T(70, 440, "Buffered two-stage amplifier · U1 unity-gain buffer · U2 non-inverting gain 1 + RF/RG = 3 · CC feed-forward compensation · CL = 2 pF")],
  };
}

/* ------------------------------------------------------------------ */
/*  3. Five-transistor OTA                                             */
/* ------------------------------------------------------------------ */

function buildOta(): Schematic {
  const { C, W, T } = builder();
  // PMOS mirror load devices are rotated 180° so their sources sit on the VDD
  // rail above them; their drains feed the NMOS input pair below.
  return {
    components: [
      C("V", "VSUP", 110, 110, { value: "1.8" }),
      C("GND", "", 110, 160),
      C("VDD", "", 240, 120),
      C("VDD", "", 390, 120),
      C("PMOS", "M3", 270, 170, { value: "W=20u L=1u", rot: 2 }),
      C("PMOS", "M4", 420, 170, { value: "W=20u L=1u", rot: 2 }),
      C("NMOS", "M1", 210, 330, { value: "W=10u L=1u" }),
      C("NMOS", "M2", 360, 330, { value: "W=10u L=1u" }),
      C("NMOS", "M5", 340, 460, { value: "W=20u L=1u" }),
      C("GND", "", 370, 520),
      C("PORT", "VIN+", 110, 330),
      C("PORT", "VIN-", 250, 330),
      C("PORT", "VBIAS", 220, 460),
      C("PORT", "VOUT", 470, 250),
    ],
    wires: [
      // supply: VSUP+ feeds the VDD rail element above M3
      W([110, 60], [240, 60], [240, 120]),
      // diode-connected M3: gate to its drain (the M3/M1 drain node)
      W([240, 220], [240, 280]),
      // mirror gates: M4 gate around the top to M3 gate, then down to the M3 drain
      W([470, 170], [500, 170], [500, 40], [320, 40], [320, 170]),
      W([320, 170], [320, 240], [240, 240]),
      // M4 drain to M2 drain
      W([390, 220], [390, 280]),
      // input ports
      W([110, 330], [160, 330]),
      W([250, 330], [310, 330]),
      // tail node: M1 source + M2 source + M5 drain
      W([240, 380], [240, 410], [390, 410], [390, 380]),
      // M5 source to ground, VBIAS port to M5 gate
      W([370, 510], [370, 520]),
      W([220, 460], [290, 460]),
      // single-ended output at the M4/M2 drain node
      W([390, 250], [470, 250]),
    ],
    texts: [T(70, 580, "Five-transistor OTA · tail current set by VBIAS · active mirror load M3/M4 · single-ended output at VOUT")],
  };
}

/* ------------------------------------------------------------------ */
/*  4. RC low-pass filter                                              */
/* ------------------------------------------------------------------ */

function buildRcLowpass(): Schematic {
  const { C, W, T } = builder();
  return {
    components: [
      C("VPULSE", "VIN", 140, 270, { value: "PULSE(0 5 1k)" }),
      C("GND", "", 140, 360),
      C("R", "R1", 220, 200, { value: "1k" }),
      C("C", "C1", 340, 280, { value: "100n", rot: 1 }),
      C("GND", "", 340, 360),
      C("PORT", "VOUT", 440, 200),
    ],
    wires: [
      W([140, 220], [140, 200], [180, 200]),
      W([260, 200], [440, 200]),
      W([340, 200], [340, 240]),
      W([340, 320], [340, 360]),
      W([140, 320], [140, 360]),
    ],
    texts: [T(90, 90, "RC low-pass · τ = R·C = 100 µs · fc = 1/(2πRC) ≈ 1.59 kHz")],
  };
}

/* ------------------------------------------------------------------ */
/*  5. NMOS current mirror                                             */
/* ------------------------------------------------------------------ */

function buildCurrentMirror(): Schematic {
  const { C, W, T } = builder();
  return {
    components: [
      C("V", "VSUP", 100, 120, { value: "3.3" }),
      C("GND", "", 100, 220),
      C("VDD", "", 200, 50),
      C("VDD", "", 480, 50),
      C("R", "R1", 200, 130, { value: "10k", rot: 1 }),
      C("R", "R2", 480, 130, { value: "10k", rot: 1 }),
      C("NMOS", "M1", 200, 240, { value: "W=10u L=1u" }),
      C("NMOS", "M2", 450, 240, { value: "W=10u L=1u" }),
      C("GND", "", 230, 340),
      C("GND", "", 480, 340),
      C("PORT", "VOUT", 560, 180),
    ],
    wires: [
      W([100, 70], [100, 50], [480, 50]),
      W([100, 170], [100, 220]),
      W([200, 50], [200, 90]),
      W([480, 50], [480, 90]),
      W([200, 170], [230, 170], [230, 190]),
      W([150, 240], [120, 240], [120, 160], [400, 160], [400, 240]),
      W([120, 190], [230, 190]),
      W([480, 170], [480, 190]),
      W([480, 180], [560, 180]),
      W([230, 290], [230, 340]),
      W([480, 290], [480, 340]),
    ],
    texts: [T(80, 430, "NMOS current mirror · IREF ≈ (3.3 V − VGS1)/10 kΩ · M2 : M1 = 1 : 1 · R2 converts IOUT to VOUT")],
  };
}

/* ------------------------------------------------------------------ */
/*  6. CMOS inverter                                                   */
/* ------------------------------------------------------------------ */

function buildCmosInverter(): Schematic {
  const { C, W, T } = builder();
  // PMOS is rotated 180° so its source (top pin) feeds from VDD and its drain joins the NMOS drain.
  return {
    components: [
      C("V", "VSUP", 100, 110, { value: "1.8" }),
      C("GND", "", 100, 160),
      C("VDD", "", 240, 50),
      C("PMOS", "M2", 270, 140, { value: "W=20u L=1u", rot: 2 }),
      C("NMOS", "M1", 270, 240, { value: "W=10u L=1u" }),
      C("GND", "", 300, 350),
      C("VPULSE", "VIN", 110, 290, { value: "PULSE(0 1.8 1k)" }),
      C("GND", "", 110, 340),
      C("PORT", "VOUT", 450, 190),
    ],
    wires: [
      W([100, 60], [100, 50], [240, 50], [240, 90]),
      W([110, 240], [220, 240]),
      W([150, 240], [150, 100], [380, 100], [380, 140], [320, 140]),
      W([240, 190], [450, 190]),
      W([300, 290], [300, 350]),
    ],
    texts: [T(70, 450, "CMOS inverter · (W/L)p = 2 × (W/L)n for a near mid-rail switching threshold")],
  };
}

/* ------------------------------------------------------------------ */
/*  7. I2C open-drain bus driver                                       */
/* ------------------------------------------------------------------ */

function buildI2cOpenDrain(): Schematic {
  const { C, W, T } = builder();
  // VSUP feeds the VDD rail. RPU is the only pull-up; M1 is the open-drain
  // pulldown; CBUS models the shared bus capacitance; SDA is the bus port.
  return {
    components: [
      C("V", "VSUP", 100, 120, { value: "3.3" }),
      C("GND", "", 100, 220),
      C("VDD", "", 360, 60),
      C("R", "RPU", 360, 130, { value: "4.7k", rot: 1 }),
      C("NMOS", "M1", 360, 280, { value: "W=10u L=1u" }),
      C("VPULSE", "VIN", 220, 330, { value: "PULSE(0 3.3 100k)" }),
      C("C", "CBUS", 470, 300, { value: "100p", rot: 1 }),
      C("GND", "", 390, 380),
      C("GND", "", 220, 420),
      C("GND", "", 470, 380),
      C("PORT", "SDA", 560, 230),
    ],
    wires: [
      // supply rail: VSUP+ to the VDD rail symbol
      W([100, 70], [100, 60], [360, 60]),
      // VSUP- to ground
      W([100, 170], [100, 220]),
      // VDD rail to the pull-up top pin
      W([360, 60], [360, 90]),
      // pull-up bottom to M1 drain, SDA node
      W([360, 170], [360, 230], [390, 230]),
      // M1 source to ground
      W([390, 330], [390, 380]),
      // M1 gate to the input pulse source
      W([310, 280], [220, 280]),
      // input source return to ground
      W([220, 380], [220, 420]),
      // SDA node to the bus capacitor
      W([390, 230], [470, 230], [470, 260]),
      // bus capacitor return to ground
      W([470, 340], [470, 380]),
      // SDA node to the named port
      W([470, 230], [560, 230]),
    ],
    texts: [T(80, 500, "I2C open-drain driver · RPU = 4.7 kΩ · CBUS = 100 pF · rise time ≈ 0.847·RPU·CBUS ≈ 400 ns · M1 only pulls low")],
  };
}

/* ------------------------------------------------------------------ */
/*  Exported library                                                   */
/* ------------------------------------------------------------------ */

export const EXAMPLE_CIRCUITS: ExampleCircuit[] = [
  {
    id: "common-source",
    title: "Common-Source Amplifier",
    category: "Amplifiers",
    tagline: "Single-transistor inverting gain stage",
    description:
      "A gate-driven NMOS with a resistive drain load: the fundamental transconductance-to-voltage converter behind almost every analog gain block.",
    schematic: buildCommonSource(),
    breakdown: {
      overview:
        "The workhorse inverting gain stage. A gate-driven NMOS converts an input voltage into a drain-current variation, and a resistive load turns that current back into a larger, inverted output swing.",
      principle: [
        "The supply and RD set the quiescent drain current ID; the driver is kept in saturation so it behaves as a transconductor.",
        "A small signal at the gate changes ID by gm·vin, and RD converts that current into an inverted output voltage.",
        "Output headroom is bounded above by VDD and below by the saturation limit VDS ≥ VGS − VTH.",
      ],
      equations: [
        { label: "Small-signal gain", expr: "Av = −gm·(RD ∥ ro) ≈ −gm·RD" },
        { label: "Transconductance", expr: "gm = 2·ID / (VGS − VTH) = √(2·µn·Cox·(W/L)·ID)" },
        { label: "Drain current (square law)", expr: "ID = ½·µn·Cox·(W/L)·VOV²,  VOV = VGS − VTH" },
        { label: "Output swing floor", expr: "VOUT,min = VOV" },
      ],
      useCases: [
        "Low-noise gain blocks in analog front-ends",
        "First gain stage of multi-stage amplifiers",
        "Device characterisation (gm, ro, ID extraction)",
      ],
      drawbacks: [
        "Gain tracks gm and RD, so it drifts with bias, process and temperature",
        "A single device offers modest gain and no offset control",
        "A resistive load burns headroom and area at low supply voltages",
      ],
      designTips: [
        "Pick W/L from the current budget, then choose RD to centre VOUT near mid-rail.",
        "Keep VOV ≥ 100–150 mV for speed, or bias in weak inversion for microwatt designs.",
        "Add source degeneration when linearity matters more than gain.",
      ],
    },
  },
  {
    id: "two-stage-opamp",
    title: "Two-Stage Miller Op-Amp",
    category: "Amplifiers",
    tagline: "Buffered cascade with RC feedback and compensation",
    description:
      "A block-level model of a compensated two-stage amplifier: unity-gain input buffer, non-inverting gain stage, Miller capacitor and capacitive load.",
    schematic: buildTwoStageOpamp(),
    breakdown: {
      overview:
        "A buffered two-stage op-amp model that shows how cascade gain, a resistive feedback network and compensation capacitors combine to form a stable, high-gain voltage amplifier.",
      principle: [
        "U1 is wired as a unity-gain buffer, isolating the signal source from the gain stage and feedback network.",
        "U2 amplifies the buffered signal with a non-inverting feedback network set by RF and RG.",
        "CC is the Miller compensation capacitor around the gain stage; CL models the load capacitance that forms the non-dominant pole with the output resistance.",
      ],
      equations: [
        { label: "Closed-loop gain", expr: "Av,cl = 1 + RF / RG" },
        { label: "Feedback factor", expr: "β = RG / (RG + RF)" },
        { label: "Loop gain", expr: "T(s) = A(s)·β" },
        { label: "Non-dominant pole", expr: "fp2 ≈ gm2 / (2π·CL)" },
      ],
      useCases: [
        "Driving capacitive loads such as ADC sampling networks",
        "Precision sensor buffers and reference scaling",
        "Studying pole splitting and phase margin in multi-stage loops",
      ],
      drawbacks: [
        "The block-level model hides transistor headroom and bias limits",
        "The Miller capacitor limits slew rate to SR ≈ I2 / CC",
        "Two high-impedance nodes require deliberate pole splitting for stability",
      ],
      designTips: [
        "Keep the non-dominant pole at 2–3× the unity-gain bandwidth.",
        "Size CC against the slew-rate and settling-time budget.",
        "Keep RF and RG large enough not to load the output, but small enough to dominate parasitic capacitance.",
      ],
    },
  },
  {
    id: "five-transistor-ota",
    title: "Five-Transistor OTA",
    category: "Amplifiers",
    tagline: "NMOS differential pair with PMOS mirror load",
    description:
      "The classic single-stage operational transconductance amplifier: an NMOS input pair, a PMOS current-mirror active load and an NMOS tail current source.",
    schematic: buildOta(),
    breakdown: {
      overview:
        "The classic single-stage differential amplifier. An NMOS input pair, a PMOS current-mirror active load and an NMOS tail source together convert a differential input voltage into a single-ended output current.",
      principle: [
        "M5 sets the tail current, which splits between M1 and M2 according to the differential input voltage.",
        "M3 is diode-connected and mirrors the left-branch current into M4, folding the differential current into a single-ended output at the M2/M4 drain node.",
        "The active mirror load doubles the effective transconductance compared with a single-ended readout.",
      ],
      equations: [
        { label: "Effective transconductance", expr: "Gm = gm1 = gm2" },
        { label: "Output resistance", expr: "Rout = ro2 ∥ ro4" },
        { label: "Differential DC gain", expr: "Av = Gm·Rout = gm1·(ro2 ∥ ro4)" },
        { label: "Unity-gain bandwidth", expr: "GBW = Gm / (2π·CL)" },
        { label: "Tail bias current", expr: "IT = ½·µn·Cox·(W/L)5·(VGS5 − VTH)²" },
      ],
      useCases: [
        "Error amplifiers in LDOs and bandgap references",
        "Input stage of two-stage and folded-cascode op-amps",
        "Gm-C filters and clocked comparators",
      ],
      drawbacks: [
        "Single-stage gain is limited to roughly gm·ro (30–45 dB in short-channel nodes)",
        "The tail source consumes headroom and contributes flicker noise",
        "A simple five-transistor topology shows systematic offset from drain-voltage mismatch",
      ],
      designTips: [
        "Bias the input pair in moderate inversion for the best gm per unit current.",
        "Use longer L on the mirror devices to raise ro and improve matching.",
        "Size M3/M4 so VDS1 ≈ VDS2 for low systematic offset.",
      ],
    },
  },
  {
    id: "rc-lowpass",
    title: "RC Low-Pass Filter",
    category: "Passive Networks",
    tagline: "First-order frequency-selective network",
    description:
      "A series resistor and shunt capacitor: the simplest low-pass filter and a clean demonstration of exponential step settling.",
    schematic: buildRcLowpass(),
    breakdown: {
      overview:
        "The simplest frequency-selective network. A series resistor and a shunt capacitor form a first-order low-pass that passes slow signals and attenuates content above its corner frequency at 20 dB per decade.",
      principle: [
        "At DC the capacitor is open, so VOUT follows VIN; the resistor only drops voltage when current flows.",
        "As frequency rises, capacitive reactance falls and a larger share of the input drops across R.",
        "In the time domain, a step input charges the capacitor exponentially with time constant τ = R·C.",
      ],
      equations: [
        { label: "Corner frequency", expr: "fc = 1 / (2π·R·C)" },
        { label: "Time constant", expr: "τ = R·C" },
        { label: "Transfer function", expr: "H(s) = 1 / (1 + s·R·C)" },
        { label: "Step response", expr: "vOUT(t) = Vstep·(1 − e^(−t/τ))" },
        { label: "10–90 % rise time", expr: "tr ≈ 2.2·τ" },
      ],
      useCases: [
        "Anti-aliasing filters ahead of data converters",
        "Reference and supply noise filtering",
        "Sensor conditioning and switch debouncing",
      ],
      drawbacks: [
        "Gentle roll-off — several orders are needed for a sharp cut-off",
        "A passive network cannot drive heavy loads without buffering",
        "Component tolerances shift the corner frequency directly",
      ],
      designTips: [
        "With R = 1 kΩ and C = 100 nF, fc ≈ 1.59 kHz and τ = 100 µs; a 1 kHz square wave shows clearly rounded edges.",
        "Drive the filter from a low-impedance source and buffer its output.",
        "Use a Sallen-Key second-order section when steeper attenuation is needed.",
      ],
    },
  },
  {
    id: "current-mirror",
    title: "NMOS Current Mirror",
    category: "Biasing",
    tagline: "Copy and scale a reference current",
    description:
      "A reference resistor and two matched NMOS devices copy a known current from one branch to another, with a second resistor converting the mirrored current to an output voltage.",
    schematic: buildCurrentMirror(),
    breakdown: {
      overview:
        "A reference resistor and two matched NMOS devices copy a known current from one branch to another. M1 is diode-connected so its gate voltage settles where its drain current matches the reference; M2 sees the same VGS and reproduces a scaled copy.",
      principle: [
        "R1 converts the supply voltage into a reference current IREF ≈ (VDD − VGS1) / R1.",
        "Diode-connected M1 forces VGS1 = VDS1, keeping the reference device saturated.",
        "M2 shares the gate node, so the output current scales with the aspect ratio (W/L)2 / (W/L)1.",
      ],
      equations: [
        { label: "Reference current", expr: "IREF = (VDD − VGS1) / R1" },
        { label: "Mirror ratio", expr: "IOUT / IREF ≈ (W/L)2 / (W/L)1" },
        { label: "Output resistance", expr: "ROUT ≈ ro2 = 1 / (λ·IOUT)" },
        { label: "Minimum output headroom", expr: "VOUT,min = VOV2 = VGS2 − VTH" },
      ],
      useCases: [
        "Distributing bias currents across an integrated circuit",
        "Active loads for differential pairs and OTAs",
        "Scaling one reference into many branch currents",
      ],
      drawbacks: [
        "Channel-length modulation makes IOUT rise with VOUT (finite ro)",
        "Threshold and β mismatch create a systematic current error",
        "VOUT must stay above VOV for M2 to remain saturated",
      ],
      designTips: [
        "Increase L to reduce λ and improve matching.",
        "Add cascode devices when an output resistance above 1 MΩ is required.",
        "With R1 = 10 kΩ and R2 = 10 kΩ, M2's drain settles near 1 V and stays above VOV; a larger R2 pushes M2 into triode.",
      ],
    },
  },
  {
    id: "cmos-inverter",
    title: "CMOS Inverter",
    category: "Digital & Mixed-Signal",
    tagline: "Complementary push-pull switching stage",
    description:
      "A PMOS pull-up and NMOS pull-down pair that inverts a logic level while drawing almost no static current in either state.",
    schematic: buildCmosInverter(),
    breakdown: {
      overview:
        "A complementary pair that converts a digital input into its inverse: a high input turns the NMOS on and pulls the output to VSS, while a low input turns the PMOS on and pulls the output to VDD. Almost no static current flows in either state.",
      principle: [
        "A gate voltage above VTH turns M1 on and cuts M2 off, so the output discharges to VSS.",
        "A gate voltage below VDD − |VTHP| turns M2 on and cuts M1 off, so the output charges to VDD.",
        "The switching threshold lies where NMOS and PMOS drive strengths balance; choosing (W/L)p ≈ 2·(W/L)n compensates for lower hole mobility.",
      ],
      equations: [
        { label: "Switching threshold (balanced)", expr: "VM ≈ VDD / 2" },
        { label: "Noise margins", expr: "NMH = VDD − VM,  NML = VM" },
        { label: "Energy per transition", expr: "E = CLOAD·VDD²" },
        { label: "Propagation delay", expr: "tp ≈ 0.69·Req·CLOAD" },
      ],
      useCases: [
        "Digital logic gates, clock buffers and level shifters",
        "Enable / invert control inside mixed-signal blocks",
        "Gain stage of crystal and ring oscillators",
      ],
      drawbacks: [
        "Short-circuit current flows briefly while the input crosses the switching threshold",
        "The input must be driven rail-to-rail to avoid static current",
        "Body diodes and ESD structures add parasitics in a real layout",
      ],
      designTips: [
        "Set (W/L)p / (W/L)n ≈ 2–3 for a symmetric trip point.",
        "Simulate with a 1 kHz pulse to watch the output slew through the switching threshold.",
        "Insert a tapered buffer when driving large capacitive loads.",
      ],
    },
  },
  {
    id: "i2c-open-drain",
    title: "I2C Open-Drain Bus Driver",
    category: "Digital & Mixed-Signal",
    tagline: "One pull-up, one pulldown, and a wired-AND data line",
    description:
      "An open-drain NMOS driver with a pull-up resistor and lumped bus capacitance: the physical layer behind I2C, SMBus, and shared interrupt lines.",
    schematic: buildI2cOpenDrain(),
    sim: { step: "100n", stop: "20u" },
    breakdown: {
      overview:
        "An open-drain stage can only pull a line low; a single pull-up resistor restores the high level. That asymmetry turns a shared wire into a safe wired-AND bus, where any device may assert a low without ever fighting another driver. This example models one I2C data line with its pull-up and bus capacitance so you can watch the RC rising edge and the transistor-driven falling edge.",
      principle: [
        "When VIN is low, M1 is off and RPU pulls SDA to VDD; the bus idles high through the resistor alone.",
        "When VIN is high, M1 turns on and sinks the pull-up current, pulling SDA low. The driver never sources current into the bus.",
        "When M1 releases, RPU charges CBUS exponentially; the 0-to-high transition is an RC rise set by RPU × CBUS.",
        "Because every device only pulls low, the line is the logical AND of all drivers: any low wins, which also enables arbitration and clock stretching.",
      ],
      equations: [
        { label: "Rise time (30–70 %)", expr: "tr ≈ 0.847 · RPU · CBUS" },
        { label: "Rise time (10–90 %)", expr: "tr ≈ 2.2 · RPU · CBUS" },
        { label: "Low-state sink current", expr: "IOL ≈ (VDD − VOL) / RPU" },
        { label: "Pull-up power while low", expr: "P ≈ VDD² / RPU" },
        { label: "Fall time (device limited)", expr: "tf ≈ 2.2 · RON,M1 · CBUS" },
      ],
      useCases: [
        "I2C, SMBus, and PMBus clock and data lines",
        "Wired-OR interrupt, reset, and fault lines",
        "Bidirectional level shifting between voltage domains",
        "Shared open-drain buses in hot-swap and backplane systems",
      ],
      drawbacks: [
        "Rising edges are slow and capacitive-load dependent; the bus length and device count are strictly limited",
        "The pull-up burns static power whenever the bus is held low",
        "Too small a pull-up raises VOL and sink current; too large a pull-up misses rise-time limits",
        "A single stuck-low device can hold the whole bus down and needs a recovery sequence",
      ],
      designTips: [
        "Choose RPU from the rise-time budget first: RPU ≤ tr,max / (0.847 · CBUS).",
        "Then check the low-state budget: RPU ≥ (VDD − VOL,max) / IOL,max.",
        "Fit the pull-up on one board only; two parallel pull-ups halve the effective resistance and double the low-state current.",
        "Simulate maximum CBUS, minimum RPU and minimum RPU tolerance as separate corners.",
      ],
    },
  },
];

export const EXAMPLE_CATEGORIES: string[] = Array.from(new Set(EXAMPLE_CIRCUITS.map((e) => e.category)));
