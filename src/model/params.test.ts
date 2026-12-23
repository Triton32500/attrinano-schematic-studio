import { describe, expect, it } from "vitest";
import {
  formatValue,
  getValueFields,
  hasAttributeFields,
  hasModelOverrides,
  MODEL_DEFAULTS_TEXT,
  parseEngineeringNumber,
  parseValue,
  resetModelFields,
  setValueField,
} from "./params";

const field = (type: Parameters<typeof getValueFields>[0], raw: string, key: string) => {
  const f = getValueFields(type, raw).find((x) => x.key === key);
  if (!f) throw new Error(`missing field ${key} for ${type}`);
  return f;
};

describe("parseEngineeringNumber", () => {
  it("parses SPICE-style engineering suffixes", () => {
    expect(parseEngineeringNumber("10k")).toBeCloseTo(10e3);
    expect(parseEngineeringNumber("2.5u")).toBeCloseTo(2.5e-6);
    expect(parseEngineeringNumber("1e-14")).toBeCloseTo(1e-14);
    expect(parseEngineeringNumber("100nF")).toBeCloseTo(100e-9);
    expect(parseEngineeringNumber("1meg")).toBeCloseTo(1e6);
    expect(parseEngineeringNumber("-0.45")).toBeCloseTo(-0.45);
    expect(parseEngineeringNumber("1.5V")).toBeCloseTo(1.5);
    expect(parseEngineeringNumber("10kΩ")).toBeCloseTo(10e3);
    expect(parseEngineeringNumber("2 MΩ")).toBeCloseTo(2e6);
  });

  it("treats an upper-case M as mega and lower-case m as milli, matching spiceNumber", () => {
    expect(parseEngineeringNumber("2M")).toBeCloseTo(2e6);
    expect(parseEngineeringNumber("2m")).toBeCloseTo(2e-3);
    expect(parseEngineeringNumber("2mA")).toBeCloseTo(2e-3);
    expect(parseEngineeringNumber("2mF")).toBeCloseTo(2e-3);
    expect(parseEngineeringNumber("1MHz")).toBeCloseTo(1e6);
    expect(parseEngineeringNumber("1MHz")).toBeCloseTo(parseEngineeringNumber("1meg")!);
  });

  it("returns null for non-numeric text", () => {
    expect(parseEngineeringNumber("")).toBeNull();
    expect(parseEngineeringNumber("abc")).toBeNull();
    expect(parseEngineeringNumber("1k+2")).toBeNull();
  });
});

describe("parseValue and formatValue", () => {
  it("splits passive base values from parasitic assignments and canonicalises order", () => {
    const parsed = parseValue("R", "10k LSER=2n CPAR=1p");
    expect(parsed.base).toBe("10k");
    expect(parsed.params).toEqual({ CPAR: "1p", LSER: "2n" });
    expect(formatValue("R", parsed.base, { LSER: "2n", CPAR: "1p" })).toBe("10k CPAR=1p LSER=2n");
    expect(formatValue("R", "10k", { LSER: "2n", CPAR: "1p", EXTRA: "x" })).toBe("10k CPAR=1p LSER=2n EXTRA=x");
    expect(parseValue("C", "1u ESR=1 ESL=1n RP=100k").params).toEqual({ RSER: "1", LSER: "1n", RPAR: "100k" });
    expect(parseValue("L", "1m DCR=2 CP=1p RP=10k").params).toEqual({ RSER: "2", CPAR: "1p", RPAR: "10k" });
  });

  it("normalises device parameter aliases", () => {
    expect(parseValue("NMOS", "W=10u MULT=3").params).toEqual({ W: "10u", M: "3" });
    expect(parseValue("OPAMP", "gain=2e5").params).toEqual({ A: "2e5" });
    expect(parseValue("OPAMP", "2e5").params).toEqual({ A: "2e5" });
    expect(parseValue("NMOS", "x4").params).toEqual({ M: "4" });
  });

  it("keeps waveform text as a source base value", () => {
    expect(parseValue("VSIN", "SIN(1 2 1k)")).toEqual({ base: "SIN(1 2 1k)", params: {} });
    expect(formatValue("VSIN", "SIN(1 2 1k)", {})).toBe("SIN(1 2 1k)");
  });
});

describe("structured value fields", () => {
  it("exposes editable fields for every model-bearing component type", () => {
    for (const type of ["R", "C", "L", "D", "NPN", "PNP", "NMOS", "PMOS", "OPAMP", "V", "I", "VSIN", "ISIN", "VPULSE", "BATTERY", "BIAS"] as const) {
      expect(hasAttributeFields(type), type).toBe(true);
      expect(getValueFields(type, "").length, type).toBeGreaterThan(0);
    }
    expect(hasAttributeFields("GND")).toBe(false);
    expect(getValueFields("GND", "")).toEqual([]);
  });

  it("lists MOS sizing, model overrides and default placeholders", () => {
    const fields = getValueFields("NMOS", "W=20u L=1u");
    expect(fields.map((f) => f.key)).toEqual(["W", "L", "M", "VTO", "KP", "LAMBDA"]);
    expect(fields.map((f) => f.group)).toEqual(["sizing", "sizing", "sizing", "model", "model", "model"]);
    expect(field("NMOS", "W=20u L=1u", "W").value).toBe("20u");
    expect(field("NMOS", "W=20u L=1u", "VTO").value).toBe("");
    expect(field("NMOS", "W=20u L=1u", "VTO").placeholder).toBe(MODEL_DEFAULTS_TEXT.NMOS.VTO);
    expect(field("PMOS", "", "VTO").placeholder).toBe("-0.45");
    let value = setValueField("NMOS", "W=20u L=1u", "VTO", "0.3");
    expect(value).toBe("W=20u L=1u VTO=0.3");
    value = setValueField("NMOS", value, "KP", "200u");
    expect(value).toBe("W=20u L=1u VTO=0.3 KP=200u");
    value = setValueField("NMOS", value, "LAMBDA", "0.1");
    expect(value).toBe("W=20u L=1u VTO=0.3 KP=200u LAMBDA=0.1");
    expect(setValueField("NMOS", value, "VTO", "")).toBe("W=20u L=1u KP=200u LAMBDA=0.1");
  });

  it("exposes diode, BJT and op-amp model fields", () => {
    expect(getValueFields("D", "").map((f) => f.key)).toEqual(["IS", "N", "RS"]);
    expect(setValueField("D", "", "IS", "1e-12")).toBe("IS=1e-12");
    expect(setValueField("D", "N=1.2 IS=1e-12", "RS", "10")).toBe("IS=1e-12 N=1.2 RS=10");

    expect(getValueFields("NPN", "").map((f) => f.key)).toEqual(["BF", "IS", "BR"]);
    expect(field("PNP", "", "BF").placeholder).toBe("60");
    expect(setValueField("PNP", "", "BF", "120")).toBe("BF=120");

    expect(getValueFields("OPAMP", "A=1e5").map((f) => f.key)).toEqual(["A", "RO", "GBW"]);
    expect(getValueFields("OPAMP", "A=1e5").find((f) => f.key === "RO")?.placeholder).toBe("0 (ideal)");
    expect(setValueField("OPAMP", "A=1e5", "RO", "75")).toBe("A=1e5 RO=75");
    expect(setValueField("OPAMP", "A=1e5 RO=75", "GBW", "1Meg")).toBe("A=1e5 RO=75 GBW=1Meg");
    expect(setValueField("OPAMP", "A=1e5 RO=75", "RO", "")).toBe("A=1e5");
  });

  it("edits passive base values and parasitics while preserving the rest", () => {
    expect(getValueFields("R", "10k CPAR=1p LSER=2n").map((f) => f.key)).toEqual(["VALUE", "CPAR", "LSER"]);
    expect(getValueFields("C", "").map((f) => f.key)).toEqual(["VALUE", "RSER", "LSER", "RPAR"]);
    expect(getValueFields("L", "").map((f) => f.key)).toEqual(["VALUE", "RSER", "CPAR", "RPAR"]);
    expect(setValueField("R", "10k", "CPAR", "1p")).toBe("10k CPAR=1p");
    expect(setValueField("R", "10k CPAR=1p LSER=2n", "VALUE", "22k")).toBe("22k CPAR=1p LSER=2n");
    expect(setValueField("C", "1u RSER=1 LSER=2n RPAR=100k", "RSER", "")).toBe("1u LSER=2n RPAR=100k");
  });

  it("exposes scalar DC source fields", () => {
    expect(field("V", "5", "VALUE")).toMatchObject({ value: "5", placeholder: "5", unit: "V", optional: false });
    expect(setValueField("V", "5", "VALUE", "3.3")).toBe("3.3");
    expect(field("BIAS", "10u", "VALUE").unit).toBe("A");
  });

  it("expands SIN fields and writes the canonical SPICE form", () => {
    const fields = getValueFields("VSIN", "SIN(1 2 1k)");
    expect(fields.map((f) => f.key)).toEqual(["OFFSET", "AMP", "FREQ", "DELAY", "THETA", "PHASE"]);
    expect(fields.map((f) => f.value)).toEqual(["1", "2", "1k", "", "", ""]);
    expect(setValueField("VSIN", "SIN(1 2 1k)", "DELAY", "10u")).toBe("SIN(1 2 1k 10u)");
    expect(setValueField("VSIN", "SIN(1 2 1k)", "PHASE", "90")).toBe("SIN(1 2 1k 0 0 90)");
    expect(setValueField("VSIN", "SIN(1 2 1k 10u 5 90)", "THETA", "")).toBe("SIN(1 2 1k 10u 0 90)");
    expect(setValueField("ISIN", "SIN(0 10u 1k)", "AMP", "20u")).toBe("SIN(0 20u 1k)");
  });

  it("derives full PULSE fields from the shorthand and writes the full form", () => {
    const fields = getValueFields("VPULSE", "PULSE(0 5 1k)");
    expect(fields.map((f) => f.key)).toEqual(["LOW", "HIGH", "DELAY", "RISE", "FALL", "WIDTH", "PERIOD"]);
    expect(fields.find((f) => f.key === "LOW")?.value).toBe("0");
    expect(fields.find((f) => f.key === "HIGH")?.value).toBe("5");
    expect(fields.find((f) => f.key === "PERIOD")?.value).toBe("1m");
    expect(fields.find((f) => f.key === "WIDTH")?.value).toBe("500u");
    expect(setValueField("VPULSE", "PULSE(0 5 1k)", "RISE", "10n")).toBe("PULSE(0 5 0 10n 0 500u 1m)");
    const full = getValueFields("VPULSE", "PULSE(1 4 0.2m 0.05m 0.05m 0.3m 1m)");
    expect(full.map((f) => f.value)).toEqual(["1", "4", "0.2m", "0.05m", "0.05m", "0.3m", "1m"]);
  });

  it("falls back to a raw field for unrecognised waveform text", () => {
    const fields = getValueFields("VSIN", "PWL(0 0 1m 1)");
    expect(fields).toHaveLength(1);
    expect(fields[0]).toMatchObject({ key: "RAW", value: "PWL(0 0 1m 1)" });
    expect(setValueField("VSIN", "PWL(0 0 1m 1)", "RAW", "SIN(0 1 1k)")).toBe("SIN(0 1 1k)");
  });
});

describe("model override helpers", () => {
  it("detects non-default model parameters only", () => {
    expect(hasModelOverrides("NMOS", "W=20u L=1u")).toBe(false);
    expect(hasModelOverrides("NMOS", "W=20u L=1u VTO=0.45")).toBe(false);
    expect(hasModelOverrides("NMOS", "W=20u L=1u VTO=0.3")).toBe(true);
    expect(hasModelOverrides("D", "IS=1e-14 N=1.05")).toBe(false);
    expect(hasModelOverrides("D", "N=2")).toBe(true);
    expect(hasModelOverrides("OPAMP", "A=1e5")).toBe(false);
    expect(hasModelOverrides("OPAMP", "A=1e5 RO=100")).toBe(true);
    expect(hasModelOverrides("R", "10k CPAR=1p")).toBe(false);
  });

  it("resets model parameters while keeping sizing and parasitics", () => {
    expect(resetModelFields("NMOS", "W=20u L=1u VTO=0.3 KP=100u LAMBDA=0.1")).toBe("W=20u L=1u");
    expect(resetModelFields("D", "IS=1e-12 N=2 RS=10")).toBe("");
    expect(resetModelFields("NPN", "BF=200 IS=1e-14 BR=2")).toBe("");
    expect(resetModelFields("OPAMP", "A=2e5 RO=100 GBW=1Meg")).toBe("");
    expect(resetModelFields("R", "10k CPAR=1p")).toBe("10k CPAR=1p");
  });
});
