/**
 * Usage counts: what the route accepts, and what a count can never carry. Each test pins down a
 * claim docs/features/usage.md makes.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/usage/route";
import { isUsageEvent, USAGE_EVENTS, usageDay } from "@/lib/usage/events";
import { readUsage, recordUsage } from "@/lib/usage/store";

const post = (body: string, headers: Record<string, string> = {}) =>
  POST(new Request("https://bearervault.xyz/api/usage", { method: "POST", body, headers }));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("a usage event", () => {
  it("is one of a fixed list of names", () => {
    for (const name of USAGE_EVENTS) expect(isUsageEvent(name)).toBe(true);
    expect(isUsageEvent("vault_created ")).toBe(false);
    expect(isUsageEvent("VAULT_CREATED")).toBe(false);
    expect(isUsageEvent({ name: "visit" })).toBe(false);
  });

  it("has no name that could hold an account, a vault or a key", () => {
    for (const name of USAGE_EVENTS) expect(name).toMatch(/^[a-z_]{3,24}$/);
  });

  it("is counted under its UTC day", () => {
    expect(usageDay(new Date("2026-12-06T23:59:59Z"))).toBe("2026-12-06");
    expect(usageDay(new Date("2026-12-07T00:00:00Z"))).toBe("2026-12-07");
  });
});

describe("POST /api/usage", () => {
  it("accepts a known name and answers with nothing", async () => {
    vi.spyOn(console, "log").mockImplementation(() => undefined);
    const response = await post("vault_created");
    expect(response.status).toBe(204);
    expect(await response.text()).toBe("");
    expect(response.headers.get("set-cookie")).toBeNull();
  });

  it("refuses anything that isn't exactly a known name", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
    for (const body of ["", "nope", '{"name":"visit","vault":"46"}', "visit?v=46", "visit\nalice.testnet"]) {
      expect((await post(body)).status).toBe(400);
    }
    expect((await post("x".repeat(500))).status).toBe(400);
    expect(log).not.toHaveBeenCalled();
  });

  it("logs the name and the day, and nothing from the request", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
    await post("link_opened", { "x-forwarded-for": "203.0.113.9", referer: "https://bearervault.xyz/v/46", cookie: "a=b" });
    expect(log).toHaveBeenCalledTimes(1);
    const line = JSON.parse(String(log.mock.calls[0][0])) as Record<string, unknown>;
    expect(Object.keys(line).sort()).toEqual(["bearer_usage", "day"]);
    expect(line.bearer_usage).toBe("link_opened");
  });
});

describe("the usage store", () => {
  it("adds one to the day's count, sending only the day and the name", async () => {
    vi.spyOn(console, "log").mockImplementation(() => undefined);
    vi.stubEnv("KV_REST_API_URL", "https://store.example/");
    vi.stubEnv("KV_REST_API_TOKEN", "t");
    const fetchMock = vi.fn(async () => Response.json({ result: 1 }));
    vi.stubGlobal("fetch", fetchMock);
    await recordUsage("vault_created", new Date("2026-12-06T10:00:00Z"));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://store.example");
    expect(JSON.parse(String(init.body))).toEqual(["HINCRBY", "bearer:usage:2026-12-06", "vault_created", "1"]);
  });

  it("never fails a request when the store is down", async () => {
    vi.spyOn(console, "log").mockImplementation(() => undefined);
    vi.stubEnv("KV_REST_API_URL", "https://store.example");
    vi.stubEnv("KV_REST_API_TOKEN", "t");
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("down"); }));
    await expect(recordUsage("visit")).resolves.toBeUndefined();
  });

  it("reads back each day's counts, and says so when there's no store", async () => {
    vi.stubEnv("KV_REST_API_URL", "");
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "");
    expect(await readUsage(2)).toBeNull();
    vi.stubEnv("KV_REST_API_URL", "https://store.example");
    vi.stubEnv("KV_REST_API_TOKEN", "t");
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ result: ["visit", "12", "vault_created", "3", "other", "9"] })));
    const days = await readUsage(2, new Date("2026-12-06T10:00:00Z"));
    expect(days?.map((d) => d.day)).toEqual(["2026-12-05", "2026-12-06"]);
    expect(days?.[1].counts).toEqual({ visit: 12, vault_created: 3 });
  });
});
