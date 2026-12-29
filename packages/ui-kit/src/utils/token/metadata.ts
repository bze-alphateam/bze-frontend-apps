import type { Metadata, MetadataSDKType } from '@bze/bzejs/cosmos/bank/v1beta1/bank'
import type { Asset } from '../../types/asset'

/** The two metadata fields the admin can change. */
export interface TokenMetadataForm {
    name: string
    description: string
}

export interface TokenMetadataChange {
    label: string
    oldValue: string
    newValue: string
}

/**
 * MsgSetDenomMetadata replaces the whole metadata object, so we rebuild it
 * from what's on-chain and swap only the editable fields. Symbol, base,
 * display, the denom units, and the URI are carried over untouched — they're
 * not editable here. Tokens that somehow have no metadata yet get the wizard's
 * canonical layout: base denom at exponent 0 + display unit at the asset's
 * decimals.
 */
export function buildUpdatedMetadata(current: MetadataSDKType | undefined, asset: Pick<Asset, 'denom' | 'ticker' | 'decimals'>, form: TokenMetadataForm): Metadata {
    const shared = {
        name: form.name.trim(),
        description: form.description.trim(),
    }

    if (current && current.base) {
        return {
            ...shared,
            denomUnits: current.denom_units.map(u => ({
                denom: u.denom,
                exponent: u.exponent,
                aliases: u.aliases,
            })),
            base: current.base,
            display: current.display,
            symbol: current.symbol,
            uri: current.uri,
            uriHash: current.uri_hash,
        }
    }

    const subdenom = asset.denom.split('/')[2] ?? asset.denom
    const displayDenom = asset.ticker.toLowerCase()
    return {
        ...shared,
        denomUnits: [
            { denom: asset.denom, exponent: 0, aliases: [subdenom] },
            { denom: displayDenom, exponent: asset.decimals, aliases: [] },
        ],
        base: asset.denom,
        display: displayDenom,
        symbol: asset.ticker,
        uri: '',
        uriHash: '',
    }
}

/** The changed fields, old → new, in form order (trimmed like the message). */
export function tokenMetadataChanges(current: TokenMetadataForm, form: TokenMetadataForm): TokenMetadataChange[] {
    const diff: TokenMetadataChange[] = []
    if (form.name.trim() !== current.name) diff.push({ label: 'Name', oldValue: current.name, newValue: form.name.trim() })
    if (form.description.trim() !== current.description) {
        diff.push({ label: 'Description', oldValue: current.description, newValue: form.description.trim() })
    }
    return diff
}

/** A denom as the chain accepts it (cosmos-sdk `ValidateDenom`). */
const DENOM = /^[a-zA-Z][a-zA-Z0-9/:._-]{2,127}$/

/**
 * Why the chain would refuse this metadata (the bank module's `Metadata.Validate`), in a few words, or '' when
 * it takes it. Tokens made before these checks can hold metadata that no longer passes them.
 */
export function bankMetadataProblem(metadata: Metadata): string {
    if (metadata.name.trim() === '') return 'no name'
    if (metadata.symbol.trim() === '') return 'no ticker'
    if (!DENOM.test(metadata.base)) return 'no valid base denom'
    if (!DENOM.test(metadata.display)) return 'no valid display unit'

    const units = metadata.denomUnits
    if (units.length > 0 && (units[0].denom !== metadata.base || units[0].exponent !== 0)) return 'its first unit is not the base denom'
    for (const [i, unit] of units.entries()) {
        if (i > 0 && unit.exponent <= units[i - 1].exponent) return 'its units are out of order'
        if (!DENOM.test(unit.denom) || units.findIndex(u => u.denom === unit.denom) !== i) return 'a unit has no valid denom'
        const aliases = unit.aliases ?? []
        if (aliases.some(a => a.trim() === '') || new Set(aliases).size !== aliases.length) return 'a unit has invalid aliases'
    }
    return units.some(u => u.denom === metadata.display) ? '' : 'its display unit is not listed'
}

const unitsOf = (metadata: MetadataSDKType) => (metadata.denom_units ?? []).map(u => [u.denom, Number(u.exponent ?? 0), ...(u.aliases ?? [])])

/** Whether `next` leaves everything but the name and the description as `current` has it. A field left out is its default. */
export const onlyTextsChange = (current: MetadataSDKType, next: MetadataSDKType): boolean =>
    (['base', 'display', 'symbol', 'uri', 'uri_hash'] as const).every(key => (current[key] ?? '') === (next[key] ?? ''))
    && JSON.stringify(unitsOf(current)) === JSON.stringify(unitsOf(next))
