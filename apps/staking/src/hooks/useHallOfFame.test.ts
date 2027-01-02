import { describe, it, expect, vi, afterEach } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { HallOfFame } from "@/lib/hall-of-fame";
import { useHallOfFame, type HallOfFameLoader } from "./useHallOfFame";

// The ticket's refetch period, written out so a change to it fails here.
const FIVE_MINUTES = 5 * 60_000;

// The hook with an injected loader: no network.
const fame = (operator: string): HallOfFame => ({
    items: [{ operator_address: operator, missed_blocks: 0, signed_blocks_window: 10000, recent_votes: { voted: 4, of: 4 } }],
    rules: { proposals: 4 },
});

afterEach(() => {
    vi.useRealTimers();
});

describe("useHallOfFame", () => {
    it("is null until Scan answers, then holds its answer", async () => {
        const load = vi.fn<HallOfFameLoader>().mockResolvedValue(fame("bzevaloper1a"));
        const { result } = renderHook(() => useHallOfFame(load));

        expect(result.current).toBeNull();
        await waitFor(() => expect(result.current).toEqual(fame("bzevaloper1a")));
        expect(load).toHaveBeenCalledTimes(1);
    });

    it("stays null when Scan fails", async () => {
        const load = vi.fn<HallOfFameLoader>().mockRejectedValue(new Error("BZE Scan answered 502"));
        const { result } = renderHook(() => useHallOfFame(load));

        await waitFor(() => expect(load).toHaveBeenCalledTimes(1));
        await act(async () => {});
        expect(result.current).toBeNull();
    });

    it("re-reads every five minutes, and hides the list when a later read fails", async () => {
        vi.useFakeTimers({ shouldAdvanceTime: true });
        const load = vi.fn<HallOfFameLoader>().mockResolvedValue(fame("bzevaloper1a"));
        const { result } = renderHook(() => useHallOfFame(load));
        await waitFor(() => expect(result.current).toEqual(fame("bzevaloper1a")));

        load.mockResolvedValue(fame("bzevaloper1b"));
        await act(() => vi.advanceTimersByTimeAsync(FIVE_MINUTES - 10_000));
        expect(load).toHaveBeenCalledTimes(1);
        await act(() => vi.advanceTimersByTimeAsync(10_000));
        expect(load).toHaveBeenCalledTimes(2);
        await waitFor(() => expect(result.current).toEqual(fame("bzevaloper1b")));

        load.mockRejectedValue(new Error("timed out"));
        await act(() => vi.advanceTimersByTimeAsync(FIVE_MINUTES));
        await waitFor(() => expect(result.current).toBeNull());
    });

    it("stops re-reading once unmounted", async () => {
        vi.useFakeTimers({ shouldAdvanceTime: true });
        const load = vi.fn<HallOfFameLoader>().mockResolvedValue(fame("bzevaloper1a"));
        const { unmount } = renderHook(() => useHallOfFame(load));
        await waitFor(() => expect(load).toHaveBeenCalledTimes(1));

        unmount();
        await vi.advanceTimersByTimeAsync(FIVE_MINUTES * 2);
        expect(load).toHaveBeenCalledTimes(1);
    });

    it("keeps a newer answer when an older, slower read comes back after it", async () => {
        vi.useFakeTimers({ shouldAdvanceTime: true });
        let answerFirst: (f: HallOfFame) => void = () => {};
        const load = vi
            .fn<HallOfFameLoader>()
            .mockImplementationOnce(() => new Promise<HallOfFame>((resolve) => { answerFirst = resolve; }))
            .mockResolvedValue(fame("bzevaloper1new"));
        const { result } = renderHook(() => useHallOfFame(load));

        await act(() => vi.advanceTimersByTimeAsync(FIVE_MINUTES));
        expect(load).toHaveBeenCalledTimes(2);
        await waitFor(() => expect(result.current).toEqual(fame("bzevaloper1new")));

        await act(async () => answerFirst(fame("bzevaloper1old")));
        expect(result.current).toEqual(fame("bzevaloper1new"));
    });
});
