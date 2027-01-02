"use client";

import {useEffect, useState} from "react";
import type {HallOfFame} from "@/lib/hall-of-fame";
import {loadHallOfFame} from "@/query/hall-of-fame";

/** The Hall of Fame changes slowly: re-read every five minutes. */
export const HALL_OF_FAME_REFETCH_MS = 5 * 60_000;

export type HallOfFameLoader = () => Promise<HallOfFame>;

/**
 * BZE Scan's Hall of Fame, re-read every five minutes; null until it answers and whenever it
 * fails, so the page hides the section and the badges without a word. Staking never waits for it.
 * Pass a stable `load` (a module-level function): a new one restarts the polling.
 */
export function useHallOfFame(load: HallOfFameLoader = loadHallOfFame): HallOfFame | null {
    const [fame, setFame] = useState<HallOfFame | null>(null);

    useEffect(() => {
        let active = true;
        // Ignore an answer that a newer read has overtaken.
        let latest = 0;
        const read = async () => {
            const id = ++latest;
            let next: HallOfFame | null;
            try {
                next = await load();
            } catch {
                next = null;
            }
            if (active && id === latest) setFame(next);
        };
        read();
        const timer = setInterval(read, HALL_OF_FAME_REFETCH_MS);
        return () => {
            active = false;
            clearInterval(timer);
        };
    }, [load]);

    return fame;
}
