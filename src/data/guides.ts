/**
 * AttriNano Devices — Circuit guides.
 *
 * Long-form reading companions for the built-in examples. Each guide adds the
 * schematic anatomy, a walk-through of the signal path, real applications,
 * speed and transition limits, a design checklist, common mistakes and FAQ.
 * Prose is original work written for the Schematic Studio.
 */

export interface GuideApplication {
  title: string;
  body: string;
}

export interface GuideLimit {
  title: string;
  body: string;
}

export interface GuideTable {
  caption: string;
  columns: string[];
  rows: string[][];
}

export interface GuideMistake {
  title: string;
  body: string;
}

export interface GuideFaq {
  q: string;
  a: string;
}

export interface CircuitGuide {
  exampleId: string;
  readingTime: string;
  tags: string[];
  /** Paragraphs explaining how to read the drawing before analysing it. */
  anatomy: string[];
  /** Component name -> role in this specific circuit. */
  partNotes: Record<string, string>;
  /** Ordered walk-through of what happens in the circuit. */
  signalPath: string[];
  applications: GuideApplication[];
  limits: GuideLimit[];
  limitsTable?: GuideTable;
  checklist: string[];
  mistakes: GuideMistake[];
  faq: GuideFaq[];
  /** Topic ids from the Learn index for further reading. */
  related: string[];
}

export const CIRCUIT_GUIDES: CircuitGuide[] = [
  /* ------------------------------------------------------------------ */
  /*  Common-source amplifier                                            */
  /* ------------------------------------------------------------------ */
  {
    exampleId: "common-source",
    readingTime: "7 min read",
    tags: ["Voltage gain", "Biasing", "Analog front-end"],
    anatomy: [
      "Read the sheet from the supply down to ground. VSUP and the VDD rail establish a 1.8 V supply; RD hangs from that rail to the drain of M1; the source of M1 returns to ground.",
      "On the left, VIN is a sine source with a 0.6 V DC offset. The offset is the DC gate bias that keeps M1 conducting; the 0.1 V amplitude is the signal you are trying to amplify.",
      "VOUT is a named port on the drain node. Naming the output makes the exported netlist readable and gives the waveform plot a stable trace name.",
    ],
    partNotes: {
      VSUP: "DC supply; sets the rail and the available output headroom.",
      RD: "Drain load. Converts the drain-current variation into an output voltage; larger RD means more gain but less swing.",
      M1: "NMOS transconductor. Its W/L and gate bias set gm and the quiescent drain current.",
      VIN: "Testbench source: 0.6 V offset biases the gate, 0.1 V amplitude exercises the gain.",
      VOUT: "Named output port on the drain node.",
    },
    signalPath: [
      "The gate sits at VGS = VIN. Once VIN exceeds the threshold voltage, M1 conducts and current flows from VDD through RD into the drain.",
      "A positive excursion at the gate increases ID. The larger drop across RD pulls the drain voltage down, so the output moves opposite to the input — that is the inversion.",
      "For small signals the transistor behaves as a transconductor: ΔID = gm·ΔVIN, and the load turns that current into ΔVOUT = −gm·(RD ∥ ro)·ΔVIN.",
      "The bias point must keep M1 saturated: VDS ≥ VGS − VTH. If VOUT falls below the overdrive voltage, the device enters triode and the gain collapses.",
    ],
    applications: [
      {
        title: "First stage of an analog front-end",
        body: "A single device gives high input impedance and voltage gain. Cascoding or replacing RD with a current source raises the gain when one stage is not enough.",
      },
      {
        title: "Device characterisation",
        body: "Sweeping the gate bias or stepping RD lets you extract gm, ro, ID and the onset of triode operation directly from the simulated waveforms.",
      },
      {
        title: "Sensor and RF preamplifiers",
        body: "With a tuned or active load, the same topology becomes a narrowband low-noise amplifier or a high-impedance buffer for a capacitive sensor.",
      },
    ],
    limits: [
      {
        title: "Gain is set by bias, not by feedback",
        body: "gm, RD and ro all move with process, supply voltage and temperature. Open-loop gain is only as stable as the bias point that sets it.",
      },
      {
        title: "Headroom versus gain",
        body: "Raising RD increases gain but consumes output swing. At low supply voltages the stage clips before it reaches the rails.",
      },
      {
        title: "Bandwidth",
        body: "The output pole is set by RD ∥ ro and the load capacitance: f−3dB ≈ 1/(2π·(RD∥ro)·CL). Larger RD or a heavier load lowers bandwidth.",
      },
    ],
    limitsTable: {
      caption: "Small-signal relationships for a resistively loaded common-source stage.",
      columns: ["Quantity", "Expression", "What it means"],
      rows: [
        ["Small-signal gain", "Av = −gm(RD ∥ ro)", "Magnitude rises with gm and load resistance; the minus sign is the inversion."],
        ["Output pole", "fp = 1/(2π(RD ∥ ro)CL)", "Large RD or heavy load capacitance lowers bandwidth."],
        ["Saturation floor", "VOUT ≥ VOV = VGS − VTH", "The device leaves saturation near the negative swing limit."],
        ["Drain current", "ID = ½·µn·Cox·(W/L)·VOV²", "Square-law bias current for a long-channel device in saturation."],
      ],
    },
    checklist: [
      "Choose the drain current from the power budget, then size W/L for the gm you need.",
      "Pick RD so the quiescent VOUT sits near mid-rail, leaving symmetric swing.",
      "Verify VDS ≥ VOV at the worst-case input and temperature.",
      "Estimate the output pole with the real load capacitance, not an open-circuit probe.",
      "Add source degeneration when linearity matters more than raw gain.",
    ],
    mistakes: [
      {
        title: "Biasing in triode",
        body: "If VOUT falls below the overdrive voltage, gm collapses and the waveform clips on the negative side. Re-centre the bias.",
      },
      {
        title: "Forgetting the load",
        body: "A scope probe, a cable or the next stage adds capacitance and lowers the output pole. Simulate with the load attached.",
      },
      {
        title: "Using a resistor at very low supply",
        body: "A resistive load burns headroom quickly. An active current-source load or a complementary stage is often better below 1 V.",
      },
    ],
    faq: [
      {
        q: "Why is the output inverted?",
        a: "A rising gate voltage increases drain current, so the drop across RD grows and VOUT falls. The transistor converts voltage to current; the resistor converts current back to an inverted voltage.",
      },
      {
        q: "Can I use a PMOS device instead?",
        a: "Yes. Swap the supply and ground roles. The same gm·R product sets the gain, and the sign of the inversion flips relative to the source.",
      },
      {
        q: "What limits the maximum gain?",
        a: "RD ∥ ro, plus whatever load is attached. Replacing RD with a current source raises the effective load resistance and therefore the gain.",
      },
    ],
    related: ["two-stage-opamp", "current-mirror", "five-transistor-ota"],
  },

  /* ------------------------------------------------------------------ */
  /*  Two-stage Miller op-amp                                            */
  /* ------------------------------------------------------------------ */
  {
    exampleId: "two-stage-opamp",
    readingTime: "8 min read",
    tags: ["Feedback", "Compensation", "Stability"],
    anatomy: [
      "Signal flows left to right. VIN feeds the non-inverting input of U1; U1's output is wired back to its own inverting input, so it acts as a unity-gain buffer.",
      "The buffered signal drives the non-inverting input of U2. RF and RG form a voltage divider from VOUT to the inverting input of U2, setting the closed-loop gain.",
      "CC bridges the U2 input side and the final output as the compensation capacitor; CL sits from VOUT to ground as the load capacitance.",
    ],
    partNotes: {
      U1: "Unity-gain input buffer. Isolates the source from the gain stage and the feedback network.",
      U2: "Gain stage. Its output drives RF, CL and the VOUT port.",
      VIN: "0.5 V amplitude sine at 1 kHz; small enough to keep both op-amps in their linear region.",
      CC: "Compensation capacitor. Creates a dominant pole and splits the poles of the two-stage loop.",
      RF: "Feedback resistor from VOUT to the summing node; with RG it sets the closed-loop gain.",
      RG: "Ground-side feedback resistor; the feedback factor is RG / (RG + RF).",
      CL: "Load capacitor that forms the non-dominant output pole with the stage output resistance.",
      VOUT: "Amplifier output and the point where the feedback network closes the loop.",
    },
    signalPath: [
      "VIN is buffered by U1 without loading the source, so the gain stage sees a low-impedance copy of the input.",
      "U2 drives VOUT through the feedback network. At low frequencies the closed-loop gain approaches 1 + RF/RG, here 1 + 50k/25k = 3.",
      "As frequency rises, CC feeds current back around U2 and splits the two high-impedance poles: one moves lower to dominate, the other moves higher toward the non-dominant pole.",
      "CL adds capacitance at the output. When its pole approaches the unity-gain frequency, phase margin falls and the step response rings.",
    ],
    applications: [
      {
        title: "ADC drivers and reference buffers",
        body: "The first stage provides gain and the second drives a switched-capacitor sampling network whose capacitance looks like CL.",
      },
      {
        title: "Sensor signal conditioning",
        body: "High input impedance from the buffer and a resistor-set gain make this a natural fit for bridge, thermocouple and photodiode front-ends.",
      },
      {
        title: "Loop-stability study",
        body: "Two-stage models are the standard testbed for pole splitting, phase margin, settling time and slew-rate analysis.",
      },
    ],
    limits: [
      {
        title: "Gain-bandwidth and phase margin",
        body: "Closed-loop gain trades against bandwidth. At low closed-loop gain the feedback factor is larger and the loop crosses unity gain at a higher frequency, where extra phase shift appears.",
      },
      {
        title: "Slew rate",
        body: "The compensation capacitor limits how fast VOUT can move: SR ≈ I2 / CC. Large output steps become straight ramps rather than exponentials.",
      },
      {
        title: "Capacitive-load stability",
        body: "CL moves the non-dominant pole down. Keep it at least two to three times above the unity-gain frequency, or add isolation resistance or a feed-forward zero.",
      },
      {
        title: "Model scope",
        body: "These are ideal controlled sources. Input offset, common-mode range, output saturation and noise are not modelled, so use the guide for the concepts rather than sign-off.",
      },
    ],
    limitsTable: {
      caption: "Design equations for the non-inverting two-stage model.",
      columns: ["Quantity", "Expression", "What it means"],
      rows: [
        ["Closed-loop gain", "Av,cl = 1 + RF/RG", "Set by the resistor ratio; here 1 + 50k/25k = 3."],
        ["Feedback factor", "β = RG/(RG + RF)", "Fraction of VOUT returned to the summing node."],
        ["Loop gain", "T(s) = A(s)·β", "How much gain is available to suppress error before crossover."],
        ["Non-dominant pole", "fp2 ≈ gm2/(2π·CL)", "Falls as load capacitance rises."],
        ["Slew rate", "SR ≈ I2/CC", "Largest rate of output change the stage can sustain."],
      ],
    },
    checklist: [
      "Set the closed-loop gain with RF/RG, then check the feedback factor β.",
      "Place the non-dominant pole at two to three times the unity-gain bandwidth.",
      "Size CC against the slew-rate and settling-time budget.",
      "Keep RF and RG large enough not to load the output, but small enough to dominate parasitic capacitance.",
      "Inspect the simulated output for overshoot or ringing as a sign of low phase margin.",
    ],
    mistakes: [
      {
        title: "Too little compensation",
        body: "A small CC leaves the two poles close together, and the phase margin falls. The time response shows peaking and ringing.",
      },
      {
        title: "Too much load capacitance",
        body: "A heavy CL drags the output pole down into the loop bandwidth. Buffer the load or isolate it with a small series resistor.",
      },
      {
        title: "Ignoring the input network",
        body: "RF and RG load the output and add noise. Very large values also interact with parasitic capacitance at the summing node.",
      },
    ],
    faq: [
      {
        q: "Why are there two stages?",
        a: "One stage can give high gain or drive a load, but rarely both. The first stage provides gain; the second provides output swing and current.",
      },
      {
        q: "What does the Miller capacitor actually do?",
        a: "It exploits the gain of U2 to make a small capacitor look large at the input node. That splits the poles: the dominant pole moves lower and the output pole moves higher.",
      },
      {
        q: "Why keep U1 as a buffer?",
        a: "It stops the signal source impedance from adding gain error and stops the feedback network from loading the source.",
      },
    ],
    related: ["five-transistor-ota", "common-source", "rc-lowpass"],
  },

  /* ------------------------------------------------------------------ */
  /*  Five-transistor OTA                                                */
  /* ------------------------------------------------------------------ */
  {
    exampleId: "five-transistor-ota",
    readingTime: "8 min read",
    tags: ["Differential pair", "Active load", "Transconductance"],
    anatomy: [
      "M1 and M2 form the NMOS source-coupled input pair. Their sources meet at the tail node, which is fed by the drain of M5.",
      "M3 and M4 are the PMOS current-mirror load: M3 is diode-connected, and M4 copies its current into the output branch. Their sources sit on the VDD rail above them.",
      "VIN+ and VIN− drive the gates of M1 and M2. VBIAS sets the gate voltage of M5, and VOUT is the single-ended output at the M2/M4 drain node.",
    ],
    partNotes: {
      VSUP: "1.8 V DC supply feeding the VDD rail.",
      M1: "Left NMOS input device driven by VIN+.",
      M2: "Right NMOS input device driven by VIN−.",
      M3: "Diode-connected PMOS load; its gate-drain tie sets the mirror bias.",
      M4: "PMOS mirror output device; its drain meets M2's drain at VOUT.",
      M5: "NMOS tail current source controlled by VBIAS.",
      "VIN+": "Non-inverting input port; raises M1 current when it rises.",
      "VIN-": "Inverting input port; raises M2 current when it rises.",
      VBIAS: "Bias port for the tail device gate.",
      VOUT: "Single-ended output at the high-impedance M2/M4 drain node.",
    },
    signalPath: [
      "M5 draws a tail current IT. With equal inputs, M1 and M2 share IT equally and the mirror load passes an equal current to the output branch.",
      "If VIN+ rises relative to VIN−, M1 takes more of the tail current while M2 takes less. M3 mirrors the extra left-branch current into M4.",
      "M4 pushes more current into the output node while M2 sinks less; the difference flows into the output resistances and VOUT rises. The differential input has become a single-ended output.",
      "The mirror load nearly doubles the effective transconductance compared with reading one branch alone: both halves of the input pair contribute to the output current.",
    ],
    applications: [
      {
        title: "Error amplifiers in regulators",
        body: "LDO and switching-regulator loops need a high-gain differential stage that compares a feedback voltage with a reference.",
      },
      {
        title: "Input stage of multi-stage op-amps",
        body: "The five-transistor OTA is the standard first stage of two-stage, folded-cascode and rail-to-rail amplifiers.",
      },
      {
        title: "Gm-C filters and comparators",
        body: "Its linear transfer from differential voltage to output current makes it a building block for continuous-time filters and clocked comparator front-ends.",
      },
    ],
    limits: [
      {
        title: "Single-stage gain ceiling",
        body: "DC gain is roughly gm·(ro2 ∥ ro4), often 30–45 dB in short-channel processes. More gain requires cascoding or a second stage.",
      },
      {
        title: "Input common-mode range",
        body: "The input pair needs enough headroom above the tail source and below the mirror supply. Beyond that range M1/M2 or M5 leaves saturation.",
      },
      {
        title: "Output swing",
        body: "VOUT can swing within roughly one overdrive voltage of each rail because two stacked devices sit between supply and ground.",
      },
      {
        title: "Systematic offset",
        body: "If the drain voltages of M1 and M2 differ, their currents differ even with zero differential input. Size the mirror devices to equalise VDS.",
      },
    ],
    limitsTable: {
      caption: "First-order performance estimates for the five-transistor OTA.",
      columns: ["Quantity", "Expression", "What it means"],
      rows: [
        ["Effective Gm", "Gm = gm1 = gm2", "Each input device contributes; the mirror folds both halves to the output."],
        ["Output resistance", "Rout = ro2 ∥ ro4", "Set by the drain resistances looking into the output node."],
        ["DC gain", "Av = Gm·Rout", "Grows with bias current only weakly through ro."],
        ["Unity-gain bandwidth", "GBW = Gm/(2π·CL)", "Set by transconductance and load capacitance."],
        ["Tail current", "IT = ½·µn·Cox·(W/L)5·VOV5²", "Bias current shared by the input pair."],
      ],
    },
    checklist: [
      "Split the tail current between the input pair and check both devices stay saturated.",
      "Size M3/M4 so VDS1 ≈ VDS2 at the intended output common-mode voltage.",
      "Choose a tail current that gives the required GBW into CL.",
      "Check the input common-mode range at both extremes of VIN+, VIN−.",
      "Use longer channels on the mirror to raise ro and improve matching.",
    ],
    mistakes: [
      {
        title: "Starving the tail source",
        body: "If VBIAS is too low, M5 enters triode and the tail current collapses. Keep enough VDS across M5.",
      },
      {
        title: "Ignoring the output common-mode",
        body: "The output node is high impedance; a small current mismatch swings it close to a rail and pushes M2 or M4 into triode.",
      },
      {
        title: "Using minimum-length mirrors",
        body: "Short-channel output conductance lowers ro and gain, and makes the mirror ratio more sensitive to VDS.",
      },
    ],
    faq: [
      {
        q: "Why is it called an OTA rather than an op-amp?",
        a: "Because its natural output is a current proportional to the differential input voltage. With a high-impedance load that current becomes a large voltage, so it also works as an op-amp stage.",
      },
      {
        q: "Why does the mirror double the transconductance?",
        a: "A differential input steers current out of one branch and into the other. The mirror copies the first branch's change to the output, so both changes add at the output node.",
      },
      {
        q: "How do I improve the gain?",
        a: "Raise ro: longer channels, cascode devices on the output branch, or a folded-cascode topology. A second gain stage is the other route.",
      },
    ],
    related: ["two-stage-opamp", "current-mirror", "common-source"],
  },

  /* ------------------------------------------------------------------ */
  /*  RC low-pass filter                                                 */
  /* ------------------------------------------------------------------ */
  {
    exampleId: "rc-lowpass",
    readingTime: "6 min read",
    tags: ["Filtering", "Time constant", "Anti-aliasing"],
    anatomy: [
      "VIN is a pulse source driving the left end of R1. R1 sits in series with the signal path, and C1 shunts the output node to ground.",
      "VOUT is taken across C1. At DC the capacitor is open, so VOUT follows VIN; at high frequency the capacitor's falling reactance pulls VOUT toward ground.",
      "The testbench pulse makes the time-domain behaviour obvious: each edge charges or discharges C1 through R1 along an exponential curve.",
    ],
    partNotes: {
      VIN: "Pulse source; its edges expose the exponential step response.",
      R1: "Series resistor; with C1 it sets the time constant τ = R·C.",
      C1: "Shunt capacitor; stores charge and shunts high-frequency content to ground.",
      VOUT: "Filtered output across C1.",
    },
    signalPath: [
      "Before the input edge, assume C1 is discharged and VOUT is at the low level.",
      "When VIN steps high, current flows through R1 into C1. The capacitor voltage rises quickly at first, then slows as the voltage difference across R1 shrinks.",
      "The rise follows vOUT(t) = Vstep·(1 − e^(−t/τ)). After one time constant it reaches 63 % of the step; after five it is within 1 %.",
      "On the falling edge the capacitor discharges back through R1 with the same time constant. In the frequency domain the corner sits where the resistor and capacitor impedances are equal.",
    ],
    applications: [
      {
        title: "Anti-aliasing ahead of a data converter",
        body: "A first-order section knocks down out-of-band noise before sampling. Higher-order active filters add more roll-off when one pole is not enough.",
      },
      {
        title: "Switch debouncing and sensor conditioning",
        body: "A pulse shorter than the time constant is averaged away, so slow RC sections are common on mechanical switches and resistive sensors.",
      },
      {
        title: "Supply and reference filtering",
        body: "A series resistor and local capacitor clean up high-frequency ripple on a bias or reference line, provided the DC drop is acceptable.",
      },
      {
        title: "Open-drain rise-time model",
        body: "The same RC network describes an I2C pull-up charging bus capacitance; in that case RPU and CBUS set the rising edge.",
      },
    ],
    limits: [
      {
        title: "Gentle roll-off",
        body: "One pole gives only 20 dB per decade above the corner. Several orders are needed for a sharp cut-off.",
      },
      {
        title: "Tolerance and loading",
        body: "The corner moves directly with R and C tolerance. The load also sits in parallel with C1 and shifts the response.",
      },
      {
        title: "Rise time versus bandwidth",
        body: "A slower corner gives more attenuation but stretches every edge. For a step, tr ≈ 2.2·τ for a 10–90 % transition.",
      },
      {
        title: "Bidirectional use",
        body: "A passive RC can only drive a high-impedance load. Insert a buffer before driving cables or low-impedance stages.",
      },
    ],
    limitsTable: {
      caption: "Time- and frequency-domain relationships of a first-order RC section.",
      columns: ["Quantity", "Expression", "What it means"],
      rows: [
        ["Time constant", "τ = R·C", "Time to reach 63 % of a step."],
        ["Corner frequency", "fc = 1/(2πRC)", "−3 dB point; 20 dB/decade beyond it."],
        ["Step response", "vOUT(t) = Vstep(1 − e^(−t/τ))", "Exponential charging through R."],
        ["10–90 % rise time", "tr ≈ 2.2·τ", "Edge speed in the time domain."],
        ["Attenuation at f ≫ fc", "|H(f)| ≈ fc/f", "One pole rolls off gently."],
      ],
    },
    checklist: [
      "Pick τ from the fastest edge you must preserve, or fc from the stop-band target.",
      "Keep R large enough not to load the source, and small enough not to load the output.",
      "Include source resistance and load impedance in the effective R and C.",
      "Check component tolerance at the worst-case corner.",
      "Buffer the output if the next stage has low input impedance.",
    ],
    mistakes: [
      {
        title: "Forgetting the source impedance",
        body: "A sensor or divider output adds series resistance, so the actual τ is larger than R·C on the schematic.",
      },
      {
        title: "Using an RC as a low-impedance driver",
        body: "A heavy load sits across C1 and shifts both the corner and the DC level. Buffer it first.",
      },
      {
        title: "Confusing rise time with delay",
        body: "The time constant sets how long the edge takes, not a pure delay. The waveform starts changing immediately, just slowly.",
      },
    ],
    faq: [
      {
        q: "Why is the corner at 1/(2πRC) rather than 1/RC?",
        a: "The time constant is RC, but the −3 dB frequency is the angular frequency 1/RC divided by 2π to convert radians per second to hertz.",
      },
      {
        q: "How many time constants to settle?",
        a: "About one for 63 %, three for 95 %, and five for better than 1 %. Precision settling budgets usually count more.",
      },
      {
        q: "How do I get a steeper filter?",
        a: "Cascade buffered RC sections or use an active Sallen-Key or biquad topology. Each additional pole costs another RC and usually an amplifier.",
      },
    ],
    related: ["i2c-open-drain", "two-stage-opamp", "common-source"],
  },

  /* ------------------------------------------------------------------ */
  /*  NMOS current mirror                                                */
  /* ------------------------------------------------------------------ */
  {
    exampleId: "current-mirror",
    readingTime: "6 min read",
    tags: ["Biasing", "Current copying", "Matching"],
    anatomy: [
      "The left branch is the reference: VSUP feeds R1, which sets the current into M1. M1 is diode-connected, with its gate tied to its drain.",
      "The right branch is the output: M2 shares the same gate node, so it sees the same VGS as M1. R2 converts M2's drain current into a voltage at VOUT.",
      "The supply rail runs across the top through two VDD symbols, and both sources return to ground.",
    ],
    partNotes: {
      VSUP: "3.3 V DC supply; the reference resistor converts it into a current.",
      R1: "Reference resistor. With VGS1 it sets IREF ≈ (VDD − VGS1)/R1.",
      R2: "Output load resistor that turns the mirrored current into VOUT.",
      M1: "Diode-connected reference NMOS; its gate voltage settles where its drain current matches IREF.",
      M2: "Output NMOS sharing the gate node; copies and scales IREF by its aspect ratio.",
      VOUT: "Output port at the drain of M2.",
    },
    signalPath: [
      "VSUP drives current through R1 into the diode-connected M1. Because gate and drain are tied, M1 automatically sits in saturation once it conducts.",
      "The gate voltage rises until M1 sinks exactly the current supplied through R1. That VGS is now stored on the shared gate node.",
      "M2 sees the same VGS. With equal W/L it sinks nearly the same current, so IOUT ≈ IREF; changing its W/L scales the copy.",
      "M2's drain current flows through R2, producing VOUT = IOUT·R2, as long as VOUT stays high enough to keep M2 saturated.",
    ],
    applications: [
      {
        title: "Bias distribution on an IC",
        body: "One reference current is mirrored to many branches, each scaled by device ratio, area and multiplier.",
      },
      {
        title: "Active loads",
        body: "A mirror replaces a large resistor in differential pairs and op-amp stages, raising output resistance without sacrificing headroom.",
      },
      {
        title: "Current-steering DACs",
        body: "Binary- or thermometer-weighted mirrors turn digital codes into matched current sources.",
      },
    ],
    limits: [
      {
        title: "Channel-length modulation",
        body: "IOUT rises slowly with VOUT because ro is finite. Cascoding or longer channels flatten the output characteristic.",
      },
      {
        title: "Mismatch",
        body: "Threshold and β mismatch between M1 and M2 create a systematic ratio error; longer, wider devices and common-centroid layout reduce it.",
      },
      {
        title: "Output headroom",
        body: "VOUT must stay above the overdrive voltage of M2. A load resistor that is too large pushes M2 into triode and the mirror ratio collapses.",
      },
      {
        title: "Reference headroom",
        body: "The reference branch needs VDD above VGS1 plus the drop across R1; at low supply the current becomes very sensitive to threshold voltage.",
      },
    ],
    limitsTable: {
      caption: "First-order design relationships for a simple NMOS mirror.",
      columns: ["Quantity", "Expression", "What it means"],
      rows: [
        ["Reference current", "IREF = (VDD − VGS1)/R1", "Set by the supply, the diode drop and R1."],
        ["Mirror ratio", "IOUT/IREF ≈ (W/L)2/(W/L)1", "Scales by aspect ratio when both devices are saturated."],
        ["Output resistance", "ROUT ≈ ro2 = 1/(λ·IOUT)", "Finite and falls as current rises."],
        ["Minimum output", "VOUT,min = VOV2 = VGS2 − VTH", "Below this M2 enters triode."],
        ["Reference drop", "VR1 = VDD − VGS1", "Must stay positive and large enough to define the current."],
      ],
    },
    checklist: [
      "Set the reference current with R1 and check the resulting VGS1 fits the supply.",
      "Pick the mirror ratio from the required branch currents.",
      "Choose R2 so VOUT stays above VOV2 at the maximum mirrored current.",
      "Increase L on M1/M2 to raise ro and improve matching.",
      "Add cascode devices if the output resistance requirement is above roughly 1 MΩ.",
    ],
    mistakes: [
      {
        title: "Over-loading the output",
        body: "A large R2 pulls VOUT below VOV2 and M2 leaves saturation, so IOUT falls well short of the ratio prediction.",
      },
      {
        title: "Ignoring the reference drop",
        body: "If VDD is close to VGS1, R1 carries a tiny voltage and the current varies wildly with threshold and temperature.",
      },
      {
        title: "Minimum-length devices",
        body: "Short channels have large λ and poorer matching. Use longer devices where ratio accuracy matters more than area.",
      },
    ],
    faq: [
      {
        q: "Why is M1 diode-connected?",
        a: "Tying gate to drain forces VDS = VGS, which keeps the device saturated and makes the gate voltage settle to the value that carries IREF.",
      },
      {
        q: "How accurate is the copy?",
        a: "With identical W/L and long channels, within a few percent in a typical process. Mismatch, finite ro and drain-voltage differences add error.",
      },
      {
        q: "Can I make a 1:4 mirror?",
        a: "Yes: scale M2's width or use four parallel unit devices. Matching improves when both sides are built from identical unit cells.",
      },
    ],
    related: ["five-transistor-ota", "common-source", "two-stage-opamp"],
  },

  /* ------------------------------------------------------------------ */
  /*  CMOS inverter                                                      */
  /* ------------------------------------------------------------------ */
  {
    exampleId: "cmos-inverter",
    readingTime: "7 min read",
    tags: ["Digital", "Switching", "Open-drain foundation"],
    anatomy: [
      "M2 (PMOS) sits above M1 (NMOS). Their gates are tied together at VIN, and their drains meet at VOUT.",
      "The source of M2 connects to the VDD rail; the source of M1 connects to ground. The PMOS is drawn rotated so its source faces the rail.",
      "VIN is a pulse source that swings from 0 to 1.8 V, sweeping the input through the switching threshold so both edges are visible.",
    ],
    partNotes: {
      VSUP: "1.8 V DC supply feeding the VDD rail.",
      M2: "PMOS pull-up. Conducts when the input is low and charges VOUT toward VDD.",
      M1: "NMOS pull-down. Conducts when the input is high and discharges VOUT toward ground.",
      VIN: "Pulse input; the 1 kHz square wave exercises both transitions.",
      VOUT: "Inverted output node.",
    },
    signalPath: [
      "With VIN below the NMOS threshold, M1 is off. M2 sees a large source-gate drive and pulls VOUT up to VDD with almost no static current.",
      "As VIN rises above the threshold, M1 turns on and starts sinking current. M2 is still on, so both devices conduct briefly and the output falls.",
      "Around the switching threshold both transistors operate in saturation, and the high loop gain makes the transition steep. Once VIN is above VDD − |VTHP|, M2 turns off and M1 holds VOUT at ground.",
      "Choosing (W/L)p ≈ 2·(W/L)n compensates for lower hole mobility and centres the switching threshold near mid-rail.",
    ],
    applications: [
      {
        title: "Digital logic and clock buffers",
        body: "Inverters are the primitive of CMOS logic; tapered chains of inverters drive large clock trees and off-chip loads.",
      },
      {
        title: "Level shifting and enable logic",
        body: "An inverter between two supply domains or in a control path restores a rail-to-rail swing and provides gain.",
      },
      {
        title: "Oscillator gain stages",
        body: "A crystal or ring oscillator uses an inverting stage plus a frequency-selective network to satisfy the phase condition for oscillation.",
      },
      {
        title: "Open-drain outputs",
        body: "Remove the PMOS pull-up and leave an NMOS pulling low; add an external pull-up and the inverter becomes an open-drain I2C driver.",
      },
    ],
    limits: [
      {
        title: "Propagation delay",
        body: "Delay is set by the current available to charge or discharge the load capacitance: tp ≈ 0.69·Req·CLOAD. Wider devices and smaller loads are faster.",
      },
      {
        title: "Short-circuit current",
        body: "During every transition there is a brief window where both devices conduct. Slow input edges stretch that window and waste energy.",
      },
      {
        title: "Noise margins",
        body: "The switching threshold VM sets the high and low noise margins. An asymmetric inverter has smaller margin on one side.",
      },
      {
        title: "Input integrity",
        body: "The input must swing rail-to-rail. A floating or mid-rail input leaves both devices partly on and burns static current.",
      },
    ],
    limitsTable: {
      caption: "Switching relationships for a balanced CMOS inverter.",
      columns: ["Quantity", "Expression", "What it means"],
      rows: [
        ["Switching threshold", "VM ≈ VDD/2", "Balanced when (W/L)p ≈ 2·(W/L)n."],
        ["Noise margins", "NMH = VDD − VM, NML = VM", "Voltage noise the input can tolerate before the output moves."],
        ["Energy per transition", "E = CLOAD·VDD²", "Dynamic switching energy; rises with the square of supply."],
        ["Propagation delay", "tp ≈ 0.69·Req·CLOAD", "Driven by equivalent resistance and load capacitance."],
        ["Short-circuit window", "Input between VTH and VDD − |VTHP|", "Both devices conduct; keep edges fast."],
      ],
    },
    checklist: [
      "Set (W/L)p / (W/L)n ≈ 2–3 for a symmetric trip point.",
      "Size the devices for the load capacitance and the delay budget.",
      "Keep input edges fast to limit short-circuit current.",
      "Simulate with the real load and check overshoot and ringing.",
      "Insert tapered buffers when driving large capacitive loads or long routes.",
    ],
    mistakes: [
      {
        title: "Equal-sized devices",
        body: "Equal W/L gives a low switching threshold because hole mobility is lower. The high noise margin shrinks.",
      },
      {
        title: "Slow input edges",
        body: "A slow ramp keeps both transistors on longer, increasing short-circuit energy and delay.",
      },
      {
        title: "Expecting analog gain",
        body: "The inverter is a digital stage. If you need linear amplification, bias it at VM and add feedback, or use a proper gain stage.",
      },
    ],
    faq: [
      {
        q: "Why does a CMOS inverter draw almost no static current?",
        a: "In either stable logic state one of the two transistors is cut off, so no direct path exists between VDD and ground. Current flows mainly when switching.",
      },
      {
        q: "What is the switching threshold?",
        a: "The input voltage where VIN = VOUT. It lies near VDD/2 when the PMOS is sized about twice the NMOS.",
      },
      {
        q: "How is this related to I2C?",
        a: "An I2C pin is an open-drain NMOS like M1, with the PMOS pull-up removed and replaced by an external resistor. That prevents two drivers from fighting on a shared line.",
      },
    ],
    related: ["i2c-open-drain", "rc-lowpass", "common-source"],
  },

  /* ------------------------------------------------------------------ */
  /*  I2C open-drain bus driver                                          */
  /* ------------------------------------------------------------------ */
  {
    exampleId: "i2c-open-drain",
    readingTime: "10 min read",
    tags: ["Open-drain", "I2C", "Bus timing", "Pull-up"],
    anatomy: [
      "Start at the supply: VSUP feeds the VDD rail. RPU is the only path that pulls SDA high; it is not a push-pull output.",
      "M1 is an open-drain NMOS. Its source is grounded, its drain sits on SDA, and its gate is driven by VIN. It can only sink current — it never drives the bus high.",
      "CBUS is a lumped capacitor from SDA to ground. It stands in for the PCB trace, connector, and pin capacitance of every device on the bus. SDA is the bidirectional port.",
      "When VIN is high, M1 is on and SDA is low. When VIN is low, M1 is off and RPU pulls SDA high. Watch the rising edge: it is a slow RC curve, while the falling edge is driven hard by M1.",
    ],
    partNotes: {
      VSUP: "Bus supply (3.3 V here). The pull-up returns SDA to this rail.",
      RPU: "Pull-up resistor. Sets the rising edge and the low-state current; the single most important design choice on an open-drain bus.",
      M1: "Open-drain NMOS pulldown. High VIN turns it on and pulls SDA low; it never sources current high.",
      VIN: "Driver gate signal. A 100 kHz pulse represents a controller toggling the data line.",
      CBUS: "Lumped bus capacitance: trace, connector, and device pins. Real I2C buses budget this explicitly.",
      SDA: "Bidirectional data line shared by every device and pulled up by RPU.",
    },
    signalPath: [
      "Idle or logic high: VIN is low, M1 is off, and RPU pulls SDA to VDD. Every device on the bus sees a high through the same resistor.",
      "Driving low: VIN goes high and M1 turns on. It sinks current from RPU and from any other device that is releasing the line, so SDA falls quickly to VOL.",
      "Releasing the line: VIN goes low and M1 turns off. RPU now charges CBUS through the RC network; SDA rises exponentially with time constant RPU·CBUS.",
      "Wired-AND behaviour: if any device pulls low, the whole line is low. A device that releases the line cannot force it high while another device is pulling it low.",
      "Arbitration and clock stretching: controllers transmit while listening. If a controller sends a high but reads low, it has lost arbitration. A target may hold SCL low to pause the controller, and the pull-up restores the line only when everyone releases it.",
      "Why not push-pull: two push-pull drivers on one wire can fight (one sourcing while the other sinks), causing large current and invalid levels. Open-drain makes the bus safe by construction.",
    ],
    applications: [
      {
        title: "I2C, SMBus and PMBus",
        body: "Data and clock lines are open-drain by specification. The controller and every target share the same pull-up; bus capacitance and rise time set the usable clock rate.",
      },
      {
        title: "Bidirectional level translation",
        body: "Pull the bus up to the lower supply rail, or add a pass device between two pull-up domains. Because no device ever drives high, the bus can be shared across voltage domains safely.",
      },
      {
        title: "Wired-OR interrupt and reset lines",
        body: "Any device can assert a shared interrupt or reset by pulling low; the pull-up restores the high level once all devices release.",
      },
      {
        title: "Hot-swap and fault signalling",
        body: "A failed or unpowered open-drain driver typically only pulls low or stays high-impedance, so it is less likely to force a destructive high onto a shared rail.",
      },
    ],
    limits: [
      {
        title: "Rise time is an RC problem",
        body: "The 30–70 % rise time is about 0.847·RPU·CBUS. Larger RPU or more bus capacitance slows the rising edge; the protocol gives a hard upper limit for each speed mode.",
      },
      {
        title: "Fall time is the driver's job",
        body: "M1 must sink the pull-up current plus the bus-charging current while keeping VOL below the specified maximum at the rated sink current. A weak driver or too small RPU makes VOL fail.",
      },
      {
        title: "Speed versus power",
        body: "A smaller RPU speeds up the rise but increases the low-state current and power: IOL ≈ (VDD − VOL)/RPU and P ≈ VDD²/RPU while the line is held low. A larger RPU saves power but misses faster-mode rise-time limits.",
      },
      {
        title: "Bus capacitance ceiling",
        body: "Each speed mode budgets a maximum bus capacitance. Exceeding it slows the edges beyond the rise-time limit even if the pull-up is reduced, because the driver then cannot keep VOL low.",
      },
      {
        title: "Stuck-low recovery",
        body: "If a target holds SDA low mid-byte, the controller can clock SCL up to nine times to let the target finish, then issue a stop. Some buses need a dedicated recovery sequence.",
      },
      {
        title: "Stretch and arbitration delays",
        body: "Clock stretching adds unbounded delay at the protocol level. Arbitration loses only when a controller's high is overridden by another device's low; the losing controller must release the bus immediately.",
      },
    ],
    limitsTable: {
      caption: "Typical open-drain bus budgets by speed mode. Always confirm exact limits in the current bus specification for your design.",
      columns: ["Mode", "Bit rate", "Bus cap budget", "Rise-time limit"],
      rows: [
        ["Standard mode", "100 kbit/s", "400 pF", "1000 ns"],
        ["Fast mode", "400 kbit/s", "400 pF", "300 ns"],
        ["Fast mode Plus", "1 Mbit/s", "550 pF", "120 ns"],
        ["High-speed mode", "3.4 Mbit/s", "400 pF", "40 ns (current-source pull-up)"],
      ],
    },
    checklist: [
      "Estimate CBUS: trace capacitance, connector, and every device pin on the bus.",
      "Pick RPU from the rise-time budget: RPU ≤ tr,max / (0.847·CBUS).",
      "Check the low-state budget: RPU ≥ (VDD − VOL,max)/IOL,max for the actual driver.",
      "Confirm the pull-up goes to the correct rail and is fitted once on the bus, not on every board in parallel.",
      "Simulate corners: maximum CBUS with minimum RPU, and minimum CBUS with maximum RPU.",
      "Verify VOL with the real sink current, and keep probe/ESD capacitance out of the bus budget where possible.",
      "Plan a stuck-low recovery sequence and check that the controller supports clock stretching.",
    ],
    mistakes: [
      {
        title: "Two pull-ups in parallel",
        body: "Two boards or two modules each fitting RPU halve the effective pull-up. The rise gets faster, but the low-state current doubles and VOL rises.",
      },
      {
        title: "Pull-up to the wrong rail",
        body: "Pulling the bus above the lowest device's abs-max, or below another device's VIH, causes leakage or invalid levels. Translate levels deliberately.",
      },
      {
        title: "Checking VOL at the wrong current",
        body: "A driver that meets VOL at 3 mA may fail at 20 mA. Always check the test current stated with the VOL limit.",
      },
      {
        title: "Assuming a push-pull driver",
        body: "A push-pull output will fight other devices on the bus. Open-drain is what makes sharing and arbitration safe.",
      },
    ],
    faq: [
      {
        q: "Why does I2C use open-drain instead of push-pull?",
        a: "A shared line needs a safe default. With open-drain, every device can pull low and no device can force a high against another. The pull-up defines the high level, so the bus behaves as a wired-AND.",
      },
      {
        q: "How do I choose the pull-up resistor?",
        a: "Start from the rise-time limit for your mode and CBUS. Then check that the low-state current keeps VOL within spec. Simulate both tolerance extremes before committing.",
      },
      {
        q: "What limits the maximum clock rate?",
        a: "The RC rise time, the driver's fall time, bus capacitance, and the protocol's setup and hold windows. High-speed mode uses a different current-source pull-up to meet its 40 ns rise budget.",
      },
      {
        q: "What is clock stretching?",
        a: "A target holds SCL low after the controller releases it, pausing the transfer until it is ready. The wired-AND bus makes this legal and safe.",
      },
      {
        q: "Can I connect 3.3 V and 5 V devices on one bus?",
        a: "Often yes, if every device tolerates the bus voltage and the pull-up goes to the lower rail. Otherwise use a level translator or a bus switch with proper pull-ups on each side.",
      },
    ],
    related: ["cmos-inverter", "rc-lowpass", "common-source"],
  },
];

const GUIDE_MAP = new Map(CIRCUIT_GUIDES.map((g) => [g.exampleId, g]));

/** Look up the long-form guide for a built-in example, if one exists. */
export function getGuide(exampleId?: string | null): CircuitGuide | null {
  if (!exampleId) return null;
  return GUIDE_MAP.get(exampleId) ?? null;
}
