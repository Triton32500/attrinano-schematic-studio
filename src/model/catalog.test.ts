import { describe, expect, it } from "vitest";
import { COMPONENT_DEFS, COMP_TYPES, hasEditableValue, VALUE_TYPES, valuePlaceholder } from "./catalog";

describe("value-editing contract", () => {
  it("marks parts with netlist parameters as value-editable", () => {
    for (const type of ["R", "C", "L", "V", "I", "VSIN", "VPULSE", "ISIN", "BATTERY", "BIAS", "NMOS", "PMOS", "OPAMP"] as const) {
      expect(VALUE_TYPES.has(type)).toBe(true);
      expect(hasEditableValue(type)).toBe(true);
    }
  });

  it("leaves symbols without a value out of the editable set", () => {
    for (const type of ["GND", "VDD", "VSS", "NOCONN", "PORT", "PIN", "D", "NPN", "PNP"] as const) {
      expect(hasEditableValue(type)).toBe(false);
    }
  });

  it("only references real component types", () => {
    for (const type of VALUE_TYPES) expect(COMP_TYPES).toContain(type);
  });

  it("offers a usable placeholder for every editable part", () => {
    expect(valuePlaceholder("R")).toBe(COMPONENT_DEFS.R.defaultValue);
    expect(valuePlaceholder("NMOS")).toBe("W=10u L=1u");
    expect(valuePlaceholder("PMOS")).toBe("W=10u L=1u");
    expect(valuePlaceholder("OPAMP")).toBe("A=1e5");
    for (const type of VALUE_TYPES) expect(valuePlaceholder(type).length).toBeGreaterThan(0);
  });
});
