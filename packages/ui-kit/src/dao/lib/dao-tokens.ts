import type {MetadataSDKType} from '@bze/bzejs/cosmos/bank/v1beta1/bank';
import type BigNumber from 'bignumber.js';
import type {DenomBranding} from '../../types/branding';

// The factory tokens a DAO is the admin of. The chain has no "tokens of an admin" query and BZE Scan has no such
// filter, so every factory token of the chain is listed (they are few) and asked who its admin is.

/** A token's `DenomConfig`: '' is no community pool, the two rates are the chain's ratios (0.01 = 1 %). */
export interface TokenFees {
    communityPool: string;
    transferFee: BigNumber;
    gasSurcharge: BigNumber;
}

/** A factory token with its admin, and what the token actions change. */
export interface AdminToken {
    denom: string;
    /** The account that is its tokenfactory admin (a DAO's own account here). */
    admin: string;
    /** False once minting is off for good. */
    mintable: boolean;
    /** The token's whole bank metadata as the chain has it: editing it sends all of it back. */
    metadata: MetadataSDKType;
    /** The total supply in base units; null when it could not be read. */
    supply: string | null;
    /** Null when they could not be read (never "no fees"). */
    fees: TokenFees | null;
    /** Its brand kit, `kit` null when it has none; null when it could not be read. */
    brandKit: {kit: DenomBranding | null} | null;
}

/** The chain reads behind the list. Injected, so the loader needs no network. Every failure throws. */
export interface TokenAdminChain {
    /** The bank metadata of every denom of the chain (each factory token has one from its creation). */
    allMetadata(): Promise<MetadataSDKType[]>;
    authority(denom: string): Promise<{admin: string; mintable: boolean}>;
    /** The total supply in base units. */
    supply(denom: string): Promise<string>;
    fees(denom: string): Promise<TokenFees>;
    /** Null when the token has no brand kit. */
    brandKit(denom: string): Promise<DenomBranding | null>;
}

/** A factory token and who controls it, before its details are read. */
export type TokenAuthority = Pick<AdminToken, 'denom' | 'admin' | 'mintable' | 'metadata'>;

const FACTORY_PREFIX = 'factory/';
/** The admins asked at the same time. */
const BATCH = 10;

/** One more try before a read counts as failed: a single dropped request would hide every token. */
const twice = <T,>(read: () => Promise<T>): Promise<T> => read().catch(read);
const orNull = <T,>(read: () => Promise<T>): Promise<T | null> => twice(read).then((value) => value, () => null);

/** Every factory token with its admin. Throws when any of them cannot be read: a short list would look complete. */
export async function loadTokenAuthorities(chain: TokenAdminChain): Promise<TokenAuthority[]> {
    const factory = (await twice(() => chain.allMetadata())).filter((m) => m.base.startsWith(FACTORY_PREFIX));
    const tokens: TokenAuthority[] = [];
    for (let i = 0; i < factory.length; i += BATCH) {
        tokens.push(...await Promise.all(factory.slice(i, i + BATCH).map(async (metadata): Promise<TokenAuthority> => {
            const {admin, mintable} = await twice(() => chain.authority(metadata.base));
            return {denom: metadata.base, admin, mintable, metadata};
        })));
    }
    return tokens;
}

/** The tokens one of `admins` controls, with their supply, fees and brand kit (each null when it cannot be read). */
export function loadAdminTokens(chain: TokenAdminChain, authorities: readonly TokenAuthority[], admins: readonly string[]): Promise<AdminToken[]> {
    return Promise.all(authorities.filter((t) => t.admin !== '' && admins.includes(t.admin)).map(async (token): Promise<AdminToken> => {
        const [supply, fees, brandKit] = await Promise.all([
            orNull(() => chain.supply(token.denom)),
            orNull(() => chain.fees(token.denom)),
            orNull(async () => ({kit: await chain.brandKit(token.denom)})),
        ]);
        return {...token, supply, fees, brandKit};
    }));
}

/** The factory tokens and their admins, remembered for a short while: listing them asks the chain once per token. */
export interface TokenAuthorities {
    load(): Promise<TokenAuthority[]>;
    /** Forgets the list: a transaction may have changed an admin, minting or the metadata. */
    invalidate(): void;
}

/** How long the list is reused, in milliseconds. */
const AUTHORITIES_TTL = 60_000;

/** `read` behind a short memory. A read that is under way is shared; one that failed, or that was invalidated meanwhile, is not kept. */
export function rememberAuthorities(read: () => Promise<TokenAuthority[]>, now: () => number = Date.now): TokenAuthorities {
    let kept: {list: Promise<TokenAuthority[]>; until: number} | null = null;
    return {
        load() {
            if (kept && now() < kept.until) return kept.list;
            const entry = {list: read(), until: Infinity};
            kept = entry;
            entry.list.then(
                () => { entry.until = now() + AUTHORITIES_TTL; },
                () => { if (kept === entry) kept = null; },
            );
            return entry.list;
        },
        invalidate() {
            kept = null;
        },
    };
}
