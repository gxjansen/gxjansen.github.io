import { describe, it, expect, vi, afterEach } from "vitest";
import { createLimiter, withDeadline } from "../async";

afterEach(() => {
  vi.useRealTimers();
});

describe("withDeadline", () => {
  it("resolves with the value when it arrives in time", async () => {
    await expect(withDeadline(Promise.resolve(1), 50, 0)).resolves.toBe(1);
  });

  it("resolves with the fallback when the deadline passes first", async () => {
    vi.useFakeTimers();
    const slow = new Promise<number>((r) => setTimeout(() => r(1), 10_000));
    const result = withDeadline(slow, 100, 0);
    await vi.advanceTimersByTimeAsync(100);
    await expect(result).resolves.toBe(0);
  });

  it("resolves with the fallback when the promise rejects", async () => {
    await expect(
      withDeadline(Promise.reject(new Error("down")), 1000, "fallback"),
    ).resolves.toBe("fallback");
  });
});

describe("createLimiter", () => {
  it("never runs more than `max` tasks at once and runs them all", async () => {
    const limit = createLimiter(2);
    let running = 0;
    let peak = 0;
    const task = (n: number) =>
      limit(async () => {
        running++;
        peak = Math.max(peak, running);
        await new Promise((r) => setTimeout(r, 5));
        running--;
        return n;
      });
    const results = await Promise.all([1, 2, 3, 4, 5].map(task));
    expect(results).toEqual([1, 2, 3, 4, 5]);
    expect(peak).toBe(2);
  });

  it("keeps going after a task rejects", async () => {
    const limit = createLimiter(1);
    const failed = limit(() => Promise.reject(new Error("x")));
    const ok = limit(() => Promise.resolve("ok"));
    await expect(failed).rejects.toThrow("x");
    await expect(ok).resolves.toBe("ok");
  });
});
