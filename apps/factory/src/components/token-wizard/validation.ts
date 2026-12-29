import { validateBZEBech32Address, validateTokenAmount } from '@bze/bze-ui-kit'

// The checks shared with the other apps that edit a token live in ui-kit, under the wizard's own names here.
export {
    checkTokenIdentity,
    MAX_TOKEN_DESCRIPTION_LENGTH as MAX_DESCRIPTION_LENGTH,
    MAX_TOKEN_NAME_LENGTH as MAX_NAME_LENGTH,
    MIN_TOKEN_NAME_LENGTH as MIN_NAME_LENGTH,
    NATIVE_TOKEN_NAME,
    NATIVE_TOKEN_TICKER,
    validateTokenAmount as validateAmount,
    validateTokenDescription as validateDescription,
    validateTokenName as validateName,
} from '@bze/bze-ui-kit'
export type { KnownToken, TokenIdentityCheck } from '@bze/bze-ui-kit'

// Chain rules verified against x/tokenfactory (2026-07-07): subdenom ≤ 44 chars,
// no `_` or `/`. Symbol limits are UX choices for sane wallet/explorer display,
// except the symbol minimum: the lowercased symbol becomes the bank metadata's
// display denom, which must pass sdk.ValidateDenom (3–128 chars) — verified
// 2026-09-09, a 2-char symbol makes the whole creation tx fail. From bze v8.3.0
// (BZE-215) the subdenom itself must also pass sdk.ValidateDenom: a letter first
// and at least 3 characters.
export const MIN_SYMBOL_LENGTH = 3
export const MAX_SYMBOL_LENGTH = 12
export const MIN_SUBDENOM_LENGTH = 3
export const MAX_SUBDENOM_LENGTH = 44

/**
 * Every factory token uses 6 decimals — the ecosystem standard. The wizard
 * states this instead of offering a field; no other value is ever used.
 */
export const TOKEN_DECIMALS = 6

/**
 * The subdenom is always derived from the symbol, following the ecosystem's
 * micro-unit convention (ubze, uvdl, ...): "u" + lowercased symbol. The "u"
 * prefix makes it start with a letter, and any symbol validateSymbol accepts
 * yields at least MIN_SUBDENOM_LENGTH characters, so validateSubdenom accepts it.
 */
export function suggestSubdenom(symbol: string): string {
    const sanitized = symbol.toLowerCase().replace(/[^a-z0-9.-]/g, '')
    return sanitized ? `u${sanitized}` : ''
}

// All validators return an error message, or '' when the value is valid.

export function validateSymbol(symbol: string): string {
    if (!symbol) return 'Ticker is required.'
    if (symbol.length < MIN_SYMBOL_LENGTH) return `Ticker must be at least ${MIN_SYMBOL_LENGTH} characters.`
    if (symbol.length > MAX_SYMBOL_LENGTH) return `Ticker must be at most ${MAX_SYMBOL_LENGTH} characters.`
    if (!/^[A-Za-z][A-Za-z0-9]*$/.test(symbol)) {
        return 'Ticker must start with a letter and contain only letters and digits.'
    }
    return ''
}

export function validateSubdenom(subdenom: string): string {
    if (!subdenom) return 'Subdenom is required.'
    if (subdenom.length > MAX_SUBDENOM_LENGTH) {
        return `Subdenom must be at most ${MAX_SUBDENOM_LENGTH} characters.`
    }
    if (subdenom.includes('_') || subdenom.includes('/')) {
        return 'Subdenom cannot contain "_" or "/".'
    }
    if (!/^[A-Za-z0-9.-]+$/.test(subdenom)) {
        return 'Subdenom can only contain letters, digits, dots, and dashes.'
    }
    if (subdenom.length < MIN_SUBDENOM_LENGTH) {
        return `Subdenom must be at least ${MIN_SUBDENOM_LENGTH} characters.`
    }
    if (!/^[A-Za-z]/.test(subdenom)) return 'Subdenom must start with a letter.'
    return ''
}

/**
 * The admin picked in the Permissions step when it isn't the creator. `own` is the connected
 * address: choosing it here would only repeat the "My wallet" choice.
 */
export function validateAdminAddress(address: string, own: string | undefined): string {
    const trimmed = address.trim()
    if (!trimmed) return 'Enter the address that becomes the admin.'
    const result = validateBZEBech32Address(trimmed)
    if (!result.isValid) return result.message
    if (own && trimmed === own) return "That's your own wallet. Pick My wallet instead."
    return ''
}

export function validateInitialSupply(supply: string, decimals: number): string {
    const error = validateTokenAmount(supply, decimals)
    return error ? error.replace('Amount', 'Initial supply') : ''
}
