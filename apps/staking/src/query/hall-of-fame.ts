import {parseHallOfFame, type HallOfFame} from "@/lib/hall-of-fame";

// BZE Scan's Hall of Fame, through this app's `/api/scan` route. A slow or
// failing explorer only throws here: the page then shows no Hall of Fame.

export type HallOfFameFetcher = (url: string, init: {signal: AbortSignal}) => Promise<Response>;

const HALL_OF_FAME_URL = "/api/scan/validators/hall-of-fame";
const TIMEOUT_MS = 10_000;

/** The Hall of Fame as Scan states it. Throws when Scan fails, is slow or sends no list. */
export async function loadHallOfFame(fetcher: HallOfFameFetcher = (url, init) => fetch(url, init)): Promise<HallOfFame> {
    const response = await fetcher(HALL_OF_FAME_URL, {signal: AbortSignal.timeout(TIMEOUT_MS)});
    if (!response.ok) throw new Error(`BZE Scan answered ${response.status} for the Hall of Fame`);
    return parseHallOfFame(await response.json());
}
