import { describe, expect, it } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";

// RFC 9116: security.txt must carry an Expires date in the future. It is a
// static file, so this test is the reminder to bump it in time.
const MIN_DAYS_LEFT = 60;

describe("public/.well-known/security.txt", () => {
  const file = path.resolve(process.cwd(), "public/.well-known/security.txt");
  const content = fs.readFileSync(file, "utf-8");

  it(`expires more than ${MIN_DAYS_LEFT} days from now`, () => {
    const match = /^Expires:\s*(\S+)\s*$/m.exec(content);
    expect(match, "security.txt has no Expires field").not.toBeNull();
    const expires = new Date(match![1]);
    expect(Number.isNaN(expires.getTime())).toBe(false);
    const daysLeft = (expires.getTime() - Date.now()) / 86_400_000;
    expect(
      daysLeft,
      `security.txt expires ${match![1]}; move Expires forward (at most a year out)`,
    ).toBeGreaterThan(MIN_DAYS_LEFT);
  });

  it("names a contact", () => {
    expect(content).toMatch(/^Contact:\s*\S+/m);
  });
});
