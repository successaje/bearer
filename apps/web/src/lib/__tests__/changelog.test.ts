import { describe, expect, it } from "vitest";
import { CHANGELOG, changelogDate } from "@/lib/changelog";

describe("the changelog", () => {
  it("runs newest first, one entry per day, with real dates", () => {
    const dates = CHANGELOG.map((e) => e.date);
    for (const d of dates) {
      expect(d).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(new Date(`${d}T00:00:00Z`).toISOString().slice(0, 10)).toBe(d);
    }
    expect([...dates].sort().reverse()).toEqual(dates);
    expect(new Set(dates).size).toBe(dates.length);
  });

  it("names the commits behind each entry, as short hashes", () => {
    for (const e of CHANGELOG) {
      expect(e.items.length).toBeGreaterThan(0);
      expect(e.commits.length).toBeGreaterThan(0);
      for (const c of e.commits) expect(c).toMatch(/^[0-9a-f]{7}$/);
    }
  });

  it("writes dates the way the site does", () => {
    expect(changelogDate("2026-12-16")).toBe("16 Dec 2026");
    expect(changelogDate("2026-11-08")).toBe("8 Nov 2026");
  });
});
