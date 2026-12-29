import {getRestClient} from "./client";
import {isNotFound, LcdPagination, readAllPages} from "./lcd";
import type {DenomBranding, DenomBrandingRecord} from "../types/branding";
import {readDenomBranding} from "../utils/branding";

/**
 * Token brand kit queries (chain v8.2.0, x/tokenfactory). The denom travels as the `?denom=`
 * query string (factory denoms contain `/`). On a node older than v8.2.0 the routes answer 501.
 */

/**
 * The brand kit of `denom`, or `null` when none is stored (the chain answers NotFound) or the
 * answer is not a valid kit. Any other failure is thrown, so callers never mistake an error for
 * "no brand kit".
 */
export async function getDenomBranding(denom: string): Promise<DenomBranding | null> {
    try {
        const client = await getRestClient();
        const response = await client.bze.tokenfactory.denomBranding({denom});
        return readDenomBranding(response.branding);
    } catch (e) {
        if (isNotFound(e)) {
            return null;
        }
        throw e;
    }
}

/**
 * The brand kit of `denom` for a caller that is about to replace it: `null` only when the chain says
 * there is none (NotFound). An answer without a valid kit throws, like any other failure: taken for
 * "no kit", it would let an edit overwrite the one the token has.
 */
export async function readDenomBrandKit(denom: string): Promise<DenomBranding | null> {
    try {
        const client = await getRestClient();
        const response = await client.bze.tokenfactory.denomBranding({denom});
        const kit = readDenomBranding(response?.branding);
        if (!kit) throw new Error(`the brand kit of ${denom} could not be read`);
        return kit;
    } catch (e) {
        if (isNotFound(e)) {
            return null;
        }
        throw e;
    }
}

/** Every stored brand kit; records that are not a valid kit are dropped. Throws when the query fails. */
export async function getAllDenomBranding(): Promise<DenomBrandingRecord[]> {
    const client = await getRestClient();
    const records = await readAllPages<{denom?: unknown; branding?: unknown}>(async (pagination) => {
        const response = await client.bze.tokenfactory.allDenomBranding({pagination});
        return {
            list: response.denom_brandings as unknown as {denom?: unknown; branding?: unknown}[],
            pagination: response.pagination as unknown as LcdPagination,
        };
    });

    return records.flatMap((record) => {
        const branding = readDenomBranding(record.branding);
        return typeof record.denom === 'string' && branding ? [{denom: record.denom, branding}] : [];
    });
}
