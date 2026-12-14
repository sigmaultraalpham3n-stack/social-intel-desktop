import { describe, expect, it } from "vitest";
import { toCsv } from "./csv";

describe("CSV export", () => {
  it("quotes commas, quotes and new lines, and leaves missing values empty", () => {
    const csv = toCsv([{ t: 'He said "hi", twice', n: null }, { t: "two\nlines", n: 5 }], [{ label: "Title", value: (r) => r.t }, { label: "Views", value: (r) => r.n }]);
    expect(csv).toBe('Title,Views\r\n"He said ""hi"", twice",\r\n"two\nlines",5');
  });
  it("stops titles from running as spreadsheet formulas", () => {
    expect(toCsv([{ t: "=HYPERLINK(1)" }], [{ label: "T", value: (r) => r.t }])).toBe("T\r\n'=HYPERLINK(1)");
  });
});
