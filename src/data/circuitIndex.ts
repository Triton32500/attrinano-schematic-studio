/**
 * AttriNano Devices — Circuit Knowledge Index.
 * Original study catalog authored for the AttriNano Schematic Studio.
 */

export interface CircuitTopic {
  id: string;
  title: string;
  category: string;
  level: "Intro" | "Intermediate" | "Advanced";
  summary: string;
  /** id of a built-in drawable example, when one exists */
  exampleId?: string;
}

export const INDEX_CATEGORIES = [
  "Amplifiers",
  "References & Biasing",
  "Regulators",
  "Data Converters",
  "Memory",
  "Devices",
  "Clock & Interface",
] as const;

export const CIRCUIT_INDEX: CircuitTopic[] = [
  // Amplifiers
  {
    id: "common-source",
    title: "Common-Source Stage",
    category: "Amplifiers",
    level: "Intro",
    summary: "Gate-driven MOSFET with resistive or active load — the fundamental inverting transconductance-to-voltage stage.",
    exampleId: "common-source",
  },
  {
    id: "source-follower",
    title: "Source Follower (Common-Drain)",
    category: "Amplifiers",
    level: "Intro",
    summary: "Unity-gain voltage buffer with high input impedance and low output impedance, used to drive loads without loading the preceding stage.",
  },
  {
    id: "cascode-stage",
    title: "Cascode Amplifier",
    category: "Amplifiers",
    level: "Intermediate",
    summary: "Stacks a common-gate device on a common-source device to multiply output resistance and suppress the Miller effect.",
  },
  {
    id: "differential-pair",
    title: "MOS Differential Pair",
    category: "Amplifiers",
    level: "Intro",
    summary: "Source-coupled pair that amplifies the difference of two inputs while rejecting common-mode disturbances.",
  },
  {
    id: "five-transistor-ota",
    title: "Five-Transistor OTA",
    category: "Amplifiers",
    level: "Intermediate",
    summary: "Differential input pair with a current-mirror active load and tail source — the canonical single-stage OTA.",
    exampleId: "five-transistor-ota",
  },
  {
    id: "folded-cascode",
    title: "Folded-Cascode OTA",
    category: "Amplifiers",
    level: "Advanced",
    summary: "Folds signal current into a cascode branch to combine high gain, wide input common-mode range and good output swing.",
  },
  {
    id: "two-stage-opamp",
    title: "Two-Stage Miller Op-Amp",
    category: "Amplifiers",
    level: "Intermediate",
    summary: "High-gain cascade of two stages with a Miller compensation capacitor to split poles and secure phase margin.",
    exampleId: "two-stage-opamp",
  },
  {
    id: "class-ab-output",
    title: "Class-AB Output Stage",
    category: "Amplifiers",
    level: "Advanced",
    summary: "Complementary push-pull output biased just above cut-off to deliver load current efficiently with low crossover distortion.",
  },

  // References & Biasing
  {
    id: "current-mirror",
    title: "MOS Current Mirror",
    category: "References & Biasing",
    level: "Intro",
    summary: "Copies and scales a reference current using matched VGS-biased transistors; the backbone of analog biasing.",
    exampleId: "current-mirror",
  },
  {
    id: "cascode-mirror",
    title: "Cascode Current Mirror",
    category: "References & Biasing",
    level: "Intermediate",
    summary: "Adds cascode devices to boost output resistance and reduce sensitivity to drain-voltage differences.",
  },
  {
    id: "beta-multiplier",
    title: "Beta-Multiplier Reference",
    category: "References & Biasing",
    level: "Intermediate",
    summary: "Self-biased loop that generates a supply-independent current from a resistor and a ratio of device aspect ratios.",
  },
  {
    id: "ptat-ctat",
    title: "PTAT and CTAT Currents",
    category: "References & Biasing",
    level: "Intermediate",
    summary: "Complementary temperature-dependent currents that are summed to synthesize a temperature-stable reference.",
  },
  {
    id: "bandgap-reference",
    title: "Bandgap Voltage Reference",
    category: "References & Biasing",
    level: "Intermediate",
    summary: "Adds a PTAT voltage to a CTAT base-emitter voltage to obtain a near-zero temperature coefficient around 1.2 V.",
  },
  {
    id: "sub-1v-reference",
    title: "Sub-1V Voltage Reference",
    category: "References & Biasing",
    level: "Advanced",
    summary: "Current-mode or resistive-division architectures that produce a stable reference below the silicon bandgap voltage.",
  },

  // Regulators
  {
    id: "series-ldo",
    title: "Series-Pass LDO",
    category: "Regulators",
    level: "Intermediate",
    summary: "Error amplifier drives a pass transistor to hold the output fixed; dropout equals the minimum input-to-output headroom.",
  },
  {
    id: "capless-ldo",
    title: "Capless LDO",
    category: "Regulators",
    level: "Advanced",
    summary: "LDO designed for on-chip capacitance only, requiring low output impedance and careful damping of the output pole.",
  },
  {
    id: "folded-cascode-ldo",
    title: "Folded-Cascode LDO",
    category: "Regulators",
    level: "Advanced",
    summary: "Uses a folded-cascode error amplifier to isolate the pass-device gate capacitance and improve transient response.",
  },
  {
    id: "charge-pump",
    title: "Charge Pump",
    category: "Regulators",
    level: "Intermediate",
    summary: "Switched-capacitor circuit that moves charge to generate a boosted or inverted supply rail without inductors.",
  },

  // Data converters
  {
    id: "sample-and-hold",
    title: "Sample-and-Hold Circuit",
    category: "Data Converters",
    level: "Intro",
    summary: "Switch and capacitor that capture an analog value for the duration of a conversion, trading acquisition time against droop.",
  },
  {
    id: "sar-adc",
    title: "SAR ADC",
    category: "Data Converters",
    level: "Intermediate",
    summary: "Binary-search converter using a DAC, comparator and successive-approximation logic; energy-efficient at medium resolution.",
  },
  {
    id: "flash-adc",
    title: "Flash ADC",
    category: "Data Converters",
    level: "Intro",
    summary: "Parallel comparator bank with a resistor ladder that resolves all bits in one step at the cost of exponential hardware.",
  },
  {
    id: "sigma-delta-adc",
    title: "Sigma-Delta ADC",
    category: "Data Converters",
    level: "Advanced",
    summary: "Oversamples with a loop filter and quantizer, then digital filtering exchanges bandwidth for high resolution.",
  },
  {
    id: "pipeline-adc",
    title: "Pipeline ADC",
    category: "Data Converters",
    level: "Advanced",
    summary: "Cascade of low-resolution stages that pass amplified residues forward, balancing speed and resolution.",
  },

  // Memory
  {
    id: "sram-cell",
    title: "6T SRAM Cell",
    category: "Memory",
    level: "Intermediate",
    summary: "Cross-coupled inverter latch accessed by two word-line transistors; fast, volatile storage for caches and register files.",
  },
  {
    id: "dram-cell",
    title: "1T1C DRAM Cell",
    category: "Memory",
    level: "Intermediate",
    summary: "One access transistor and one storage capacitor; high density, but charge leakage requires periodic refresh.",
  },

  // Devices
  {
    id: "cmos-inverter",
    title: "CMOS Inverter",
    category: "Devices",
    level: "Intro",
    summary: "Complementary pull-up and pull-down pair with rail-to-rail swing and near-zero static current.",
    exampleId: "cmos-inverter",
  },
  {
    id: "mosfet-operation",
    title: "MOSFET Operating Regions",
    category: "Devices",
    level: "Intro",
    summary: "Cut-off, triode and saturation behaviour described by square-law and modern short-channel models.",
  },
  {
    id: "bjt-operation",
    title: "BJT Operating Regions",
    category: "Devices",
    level: "Intro",
    summary: "Cut-off, forward-active and saturation operation governed by the exponential base-emitter characteristic.",
  },
  {
    id: "transmission-gate",
    title: "CMOS Transmission Gate",
    category: "Devices",
    level: "Intro",
    summary: "Parallel NMOS and PMOS switches that pass full rail-to-rail signals with low on-resistance.",
  },
  {
    id: "level-shifter",
    title: "Level Shifter",
    category: "Devices",
    level: "Intermediate",
    summary: "Translates logic swings between voltage domains while preserving edges and limiting crowbar current.",
  },
  {
    id: "esd-clamp",
    title: "ESD Protection Clamp",
    category: "Devices",
    level: "Intermediate",
    summary: "Low-impedance discharge path that shunts transient current away from sensitive gate oxides.",
  },

  // Clock & Interface
  {
    id: "rc-lowpass",
    title: "RC Low-Pass Filter",
    category: "Clock & Interface",
    level: "Intro",
    summary: "First-order passive filter with fc = 1/(2πRC); the simplest anti-aliasing and noise-limiting network.",
    exampleId: "rc-lowpass",
  },
  {
    id: "i2c-open-drain",
    title: "I2C Open-Drain Bus Driver",
    category: "Clock & Interface",
    level: "Intro",
    summary: "Open-drain NMOS with a pull-up: wired-AND sharing, RC rise time, and the speed and transition limits of I2C and SMBus buses.",
    exampleId: "i2c-open-drain",
  },
  {
    id: "ring-oscillator",
    title: "Ring Oscillator",
    category: "Clock & Interface",
    level: "Intro",
    summary: "Odd number of inverting delay stages in a loop; oscillation frequency set by stage delay and load.",
  },
  {
    id: "lc-oscillator",
    title: "LC Oscillator",
    category: "Clock & Interface",
    level: "Intermediate",
    summary: "Resonant tank with an active negative-resistance core; phase noise is governed by tank quality factor.",
  },
  {
    id: "pll-basics",
    title: "Phase-Locked Loop",
    category: "Clock & Interface",
    level: "Advanced",
    summary: "Phase detector, charge pump, loop filter and VCO that lock a clock's phase and frequency to a reference.",
  },
  {
    id: "comparator",
    title: "Clocked Comparator",
    category: "Clock & Interface",
    level: "Intermediate",
    summary: "Regenerative latch that resolves a small differential input to a full-swing decision each clock cycle.",
  },
];

export const INDEX_LEVELS = ["Intro", "Intermediate", "Advanced"] as const;
