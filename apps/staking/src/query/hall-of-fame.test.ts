import { describe, it, expect, vi } from "vitest";
import { loadHallOfFame, type HallOfFameFetcher } from "./hall-of-fame";

// The loader against a fake /api/scan route: no network.
describe("loadHallOfFame", () => {
    it("reads the Hall of Fame through the app's /api/scan route", async () => {
        const fetcher = vi.fn<HallOfFameFetcher>().mockResolvedValue(
            new Response(JSON.stringify({ items: [{ operator_address: "bzevaloper1a" }], next_cursor: null, rules: { proposals: 4 } }), { status: 200 }),
        );

        const fame = await loadHallOfFame(fetcher);

        expect(fetcher).toHaveBeenCalledWith("/api/scan/validators/hall-of-fame", { signal: expect.any(AbortSignal) });
        expect(fame.items.map((m) => m.operator_address)).toEqual(["bzevaloper1a"]);
        expect(fame.rules).toEqual({ proposals: 4 });
    });

    it("throws when Scan fails, is unreachable or sends something else", async () => {
        await expect(loadHallOfFame(async () => new Response('{"error":"BZE Scan unavailable"}', { status: 502 }))).rejects.toThrow();
        await expect(loadHallOfFame(async () => { throw new DOMException("timed out", "TimeoutError"); })).rejects.toThrow();
        await expect(loadHallOfFame(async () => new Response('{"error":"nope"}', { status: 200 }))).rejects.toThrow();
    });
});
