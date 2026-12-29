import { ASSET_TYPE_LP } from '../../constants/assets'

// A token's name, description and amount as its creator or admin types them. The name and description
// limits are UX choices for sane wallet and explorer display, not chain rules.
export const MIN_TOKEN_NAME_LENGTH = 2
export const MAX_TOKEN_NAME_LENGTH = 64

// All validators return an error message, or '' when the value is valid.

export function validateTokenName(name: string): string {
    const trimmed = name.trim()
    if (!trimmed) return 'Name is required.'
    if (trimmed.length < MIN_TOKEN_NAME_LENGTH) return `Name must be at least ${MIN_TOKEN_NAME_LENGTH} characters.`
    if (trimmed.length > MAX_TOKEN_NAME_LENGTH) return `Name must be at most ${MAX_TOKEN_NAME_LENGTH} characters.`
    return ''
}

export const MAX_TOKEN_DESCRIPTION_LENGTH = 512

export function validateTokenDescription(description: string): string {
    if (description.length > MAX_TOKEN_DESCRIPTION_LENGTH) {
        return `Description must be at most ${MAX_TOKEN_DESCRIPTION_LENGTH} characters.`
    }
    return ''
}

/** Generic token amount check — also used by the manage flows (mint/burn). */
export function validateTokenAmount(amount: string, decimals: number): string {
    const trimmed = amount.trim()
    if (!trimmed) return 'Amount is required.'
    if (!/^\d+(\.\d+)?$/.test(trimmed)) return 'Enter a valid positive number.'
    if (!/[1-9]/.test(trimmed)) return 'Amount must be greater than zero.'
    const fraction = trimmed.split('.')[1]
    if (fraction && fraction.length > decimals) {
        return `At most ${decimals} decimal places (the token's decimals).`
    }
    return ''
}

/** The chain's native token. Its ticker and name can't be reused by a factory token. */
export const NATIVE_TOKEN_TICKER = 'BZE'
export const NATIVE_TOKEN_NAME = 'BeeZee'

/** What the identity check needs to know about a token the app already lists. */
export interface KnownToken {
    denom?: string;
    ticker?: string;
    name?: string;
    verified?: boolean;
    /** The asset type; an LP share (ASSET_TYPE_LP) is named as a pool share in the warning. */
    type?: string;
}

export interface TokenIdentityCheck {
    /** Blocking: the name is the native token's. */
    nameError: string;
    /** Blocking: the ticker is the native token's. */
    symbolError: string;
    /** Non-blocking: the ticker or name is already a verified token's or a pool share's. */
    warnings: string[];
}

/** Who already owns a ticker or name, in the warning: a pool share, or the verified token's other identifier. */
const ownerOf = (match: KnownToken, other: string | undefined, fallback: string | undefined) =>
    match.type === ASSET_TYPE_LP ? 'a BZE pool share' : `${other || fallback} (verified)`

const sameText = (a: string | undefined, b: string) => (a ?? '').trim().toLowerCase() === b.trim().toLowerCase()

/**
 * Compares the new token's ticker and name with the native token (an error) and with the
 * verified tokens in `known`, LP shares included (a warning: the chain allows duplicates, but
 * holders may confuse them). An LP share is named as a pool share, not as a verified token.
 * Case-insensitive; empty values are never compared. `ownDenom` is the token being edited, when it
 * already exists: it is never compared with itself.
 */
export function checkTokenIdentity(
    name: string,
    symbol: string,
    known: readonly KnownToken[],
    ownDenom?: string,
): TokenIdentityCheck {
    const trimmedName = name.trim()
    const trimmedSymbol = symbol.trim()
    const isNativeName = trimmedName !== '' && sameText(trimmedName, NATIVE_TOKEN_NAME)
    const isNativeSymbol = trimmedSymbol !== '' && sameText(trimmedSymbol, NATIVE_TOKEN_TICKER)

    const warnings: string[] = []
    const verified = known.filter(t =>
        t.verified &&
        !(ownDenom && t.denom === ownDenom) &&
        !sameText(t.ticker, NATIVE_TOKEN_TICKER) &&
        !sameText(t.name, NATIVE_TOKEN_NAME)
    )
    if (trimmedSymbol && !isNativeSymbol) {
        const match = verified.find(t => sameText(t.ticker, trimmedSymbol))
        if (match) {
            warnings.push(`${match.ticker} is already the ticker of ${ownerOf(match, match.name, match.ticker)}. Holders may confuse the two.`)
        }
    }
    if (trimmedName && !isNativeName) {
        const match = verified.find(t => sameText(t.name, trimmedName))
        if (match) {
            warnings.push(`${match.name} is already the name of ${ownerOf(match, match.ticker, match.name)}. Holders may confuse the two.`)
        }
    }

    return {
        nameError: isNativeName ? `${NATIVE_TOKEN_NAME} is the name of the chain's native token. Pick another one.` : '',
        symbolError: isNativeSymbol
            ? `${NATIVE_TOKEN_TICKER} is the ticker of ${NATIVE_TOKEN_NAME}, the chain's native token. Pick another one.`
            : '',
        warnings,
    }
}
