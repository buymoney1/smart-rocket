import { describe, it, expect } from "vitest";
import { normalizePhone, syntheticEmailForPhone } from "@/lib/phone";

describe("normalizePhone", () => {
  it("accepts a canonical 09XXXXXXXXX number", () => {
    expect(normalizePhone("09123456789")).toBe("09123456789");
  });

  it("converts Persian digits to Latin", () => {
    expect(normalizePhone("۰۹۱۲۳۴۵۶۷۸۹")).toBe("09123456789");
  });

  it("converts Arabic-indic digits", () => {
    expect(normalizePhone("٠٩١٢٣٤٥٦٧٨٩")).toBe("09123456789");
  });

  it("normalises +98, 0098, 98 and bare 9-prefixed numbers", () => {
    expect(normalizePhone("+989123456789")).toBe("09123456789");
    expect(normalizePhone("00989123456789")).toBe("09123456789");
    expect(normalizePhone("989123456789")).toBe("09123456789");
    expect(normalizePhone("9123456789")).toBe("09123456789");
  });

  it("strips spaces and dashes", () => {
    expect(normalizePhone("0912 345-6789")).toBe("09123456789");
  });

  it("rejects invalid inputs", () => {
    expect(normalizePhone("")).toBeNull();
    expect(normalizePhone("12345")).toBeNull();
    expect(normalizePhone("0812345678")).toBeNull();
    expect(normalizePhone("not-a-phone")).toBeNull();
  });
});

describe("syntheticEmailForPhone", () => {
  it("produces a deterministic, obviously-internal address", () => {
    expect(syntheticEmailForPhone("09123456789")).toBe("p09123456789@phone.ttswing.invalid");
  });
});
