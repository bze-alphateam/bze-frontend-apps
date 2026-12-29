import BigNumber from 'bignumber.js';
import type {EncodeObject} from '@bze/bzejs/types';
import {BRANDING_COLOR_KEYS, BRANDING_PALETTES} from '../../../constants/branding';
import {brandingFromTemplate} from '../../../constants/branding_templates';
import type {BrandingColors, BrandingPalette, DenomBranding} from '../../../types/branding';
import {validateDenomBranding} from '../../../utils/branding';
import {truncateDenom} from '../../../utils/denom';
import {brandingColorName, sameBranding, STARTING_BRANDING_TEMPLATE} from '../../../utils/token/brand-kit';
import {
    communityPoolError, denomConfigValue, feeSettingChanges, feeSettingsFromConfig, gasSurchargeError, transferFeeError, type FeeSettings,
} from '../../../utils/token/fees';
import {checkTokenIdentity, validateTokenDescription, validateTokenName} from '../../../utils/token/identity';
import {bankMetadataProblem, buildUpdatedMetadata, tokenMetadataChanges} from '../../../utils/token/metadata';
import {mintAmountError, supplyCoins} from '../../../utils/token/supply';
import type {AdminToken} from '../dao-tokens';
import {nomineeProblem} from './admin';
import type {ActionContext, ActionEntry, ActionFields} from './types';

// What a DAO does as the tokenfactory admin of a token. Every entry names its token in `fields.denom` and is
// offered only for the tokens the DAO that signs (`ctx.dao`) is the admin of: a SubDAO's token is the SubDAO's.

export const TOKEN_MINT_ID = 'token-mint';
export const TOKEN_BURN_ID = 'token-burn';
export const TOKEN_STOP_MINTING_ID = 'token-stop-minting';
export const TOKEN_METADATA_ID = 'token-metadata';
export const TOKEN_BRAND_KIT_ID = 'token-brand-kit';
export const TOKEN_FEES_ID = 'token-fees';
export const TOKEN_TRANSFER_ID = 'token-transfer-admin';
export const TOKEN_RENOUNCE_ID = 'token-renounce-admin';

/** The tokens the DAO of this context is the admin of; none while they are not known. */
export const tokensOf = (ctx: ActionContext): AdminToken[] => (ctx.tokens ?? []).filter((t) => t.admin === ctx.dao.address);

/** The token a form's fields name, when the DAO is its admin. */
export const tokenOfFields = (fields: ActionFields, ctx: ActionContext): AdminToken | undefined => tokensOf(ctx).find((t) => t.denom === fields.denom);

/** The token's name for people: the app's ticker, or the chain's own symbol for a token the app does not list. */
export const adminTokenTicker = (token: AdminToken, ctx: ActionContext): string =>
    (ctx.decimalsOf(token.denom) !== null ? ctx.ticker(token.denom) : token.metadata.symbol) || truncateDenom(token.denom);

/** The token's exponent, as its own metadata says, else as the app knows it; null when neither does (never a guess). */
export const adminTokenDecimals = (token: AdminToken, ctx: ActionContext): number | null =>
    token.metadata.denom_units.find((u) => u.denom === token.metadata.display)?.exponent ?? ctx.decimalsOf(token.denom);

/** The token's fees as the form holds them; null when they could not be read. */
export const adminTokenFees = (token: AdminToken): FeeSettings | null => (token.fees ? feeSettingsFromConfig(token.fees) : null);

/** What the treasury holds of a token, in base units; null when the treasury could not be read. */
export const heldOf = (denom: string, ctx: ActionContext): string | null => (ctx.treasury === null ? null : ctx.treasury.find((c) => c.denom === denom)?.amount ?? '0');

/** The metadata a token has now, for reading a message that replaces it; undefined for a token the relations did not read. */
export const tokenMetadataIn = (ctx: ActionContext) => (denom: string): AdminToken['metadata'] | undefined => ctx.tokens?.find((t) => t.denom === denom)?.metadata;

/** The context with one of its tokens only: what an entry offers and starts with for that token. */
const onlyToken = (ctx: ActionContext, denom: string): ActionContext => ({...ctx, tokens: ctx.tokens?.filter((t) => t.denom === denom)});

interface TokenAction {
    id: string;
    label: string;
    description: string;
    /** Whether it is offered for this token (default: always). */
    offered?: (token: AdminToken) => boolean;
    /** The form's starting values, besides the token. */
    initial?: (token: AdminToken) => ActionFields;
    /** The first problem, '' or undefined when there is none. */
    problem: (token: AdminToken, fields: ActionFields, ctx: ActionContext) => string | undefined;
    warnings?: (token: AdminToken, fields: ActionFields, ctx: ActionContext) => string[];
    message: (token: AdminToken, fields: ActionFields, ctx: ActionContext) => EncodeObject;
}

const tokenEntry = ({id, label, description, offered = () => true, initial, problem, warnings, message}: TokenAction): ActionEntry => {
    // a draft holds what was typed (`ownFields`): everything else is as the token has it when the action runs
    const filled = (token: AdminToken, fields: ActionFields): ActionFields => ({...(initial ? initial(token) : {}), ...fields});
    const validate = (fields: ActionFields, ctx: ActionContext): string | undefined => {
        if (!ctx.tokens) return 'The tokens of this DAO could not be read. Try again in a moment.';
        const token = tokenOfFields(fields, ctx);
        if (!token) return handedOver(fields, ctx) ?? 'Choose a token this DAO is the admin of.';
        return problem(token, filled(token, fields), ctx) || undefined;
    };
    return {
        id,
        label,
        description,
        available: (_dao, ctx) => !!ctx && tokensOf(ctx).some(offered),
        initialFields: (ctx) => {
            const token = tokensOf(ctx).find(offered);
            return token ? {denom: token.denom, ...(initial ? initial(token) : {})} : {denom: ''};
        },
        validate,
        ...(warnings ? {
            warnings: (fields: ActionFields, ctx: ActionContext) => {
                const token = tokenOfFields(fields, ctx);
                return token ? warnings(token, filled(token, fields), ctx) : [];
            },
        } : {}),
        build(fields, ctx) {
            const error = validate(fields, ctx);
            const token = tokenOfFields(fields, ctx);
            if (error || !token) throw new Error(error ?? 'the token is not known');
            return message(token, filled(token, fields), ctx);
        },
    };
};

/** Why a token of the DAO is not its own any more by the time the action runs; undefined when it never was. */
const handedOver = (fields: ActionFields, ctx: ActionContext): string | undefined => {
    const token = ctx.tokensBefore?.find((t) => t.denom === fields.denom && t.admin === ctx.dao.address);
    return token && `An earlier action gives up the admin of ${adminTokenTicker(token, ctx)}.`;
};

const mintingIsOff = (token: AdminToken, ctx: ActionContext) => {
    if (token.mintable) return undefined;
    const ticker = adminTokenTicker(token, ctx);
    return ctx.tokensBefore?.some((t) => t.denom === token.denom && t.mintable) ? `An earlier action turns off minting ${ticker} for good.` : `Minting ${ticker} is off for good.`;
};

/** What an amount form says when the token's exponent is not known: no amount can be turned into base units. */
export const unknownDecimalsText = (ticker: string): string => `The decimals of ${ticker} are not known, so an amount can't be entered.`;

/** The first problem of a typed amount. */
const amountProblem = (token: AdminToken, fields: ActionFields, ctx: ActionContext): string => {
    const decimals = adminTokenDecimals(token, ctx);
    return decimals === null ? unknownDecimalsText(adminTokenTicker(token, ctx)) : mintAmountError(fields.amount ?? '', decimals);
};

/** The `coins` of a mint or burn. */
const coinsField = (token: AdminToken, fields: ActionFields, ctx: ActionContext): string => {
    const decimals = adminTokenDecimals(token, ctx);
    if (decimals === null) throw new Error(unknownDecimalsText(adminTokenTicker(token, ctx)));
    return supplyCoins(fields.amount, decimals, token.denom);
};

/** Mint to the DAO's own account: the chain always mints to the signer. */
export const tokenMintEntry = tokenEntry({
    id: TOKEN_MINT_ID,
    label: 'Mint',
    description: "Create new tokens in the DAO's treasury.",
    offered: (token) => token.mintable,
    initial: () => ({amount: ''}),
    problem: (token, fields, ctx) => mintingIsOff(token, ctx) ?? amountProblem(token, fields, ctx),
    message: (token, fields, ctx) => ({
        typeUrl: '/bze.tokenfactory.MsgMint',
        value: {creator: ctx.dao.address, coins: coinsField(token, fields, ctx)},
    }),
});

/** Burn from the DAO's own account, never more than it holds: the chain burns the signer's tokens only. */
export const tokenBurnEntry = tokenEntry({
    id: TOKEN_BURN_ID,
    label: 'Burn',
    description: 'Destroy tokens the treasury holds.',
    initial: () => ({amount: ''}),
    problem: (token, fields, ctx) => {
        const held = heldOf(token.denom, ctx);
        if (held === null) return 'The treasury could not be read, so what it can burn is not known. Try again in a moment.';
        const error = amountProblem(token, fields, ctx);
        if (error) return error;
        return new BigNumber(fields.amount.trim()).shiftedBy(adminTokenDecimals(token, ctx) ?? 0).gt(held) ? 'The treasury holds less than this.' : undefined;
    },
    message: (token, fields, ctx) => ({
        typeUrl: '/bze.tokenfactory.MsgBurn',
        value: {creator: ctx.dao.address, coins: coinsField(token, fields, ctx)},
    }),
});

/** Turn minting off: the chain has no way back. */
const tokenStopMintingEntry = tokenEntry({
    id: TOKEN_STOP_MINTING_ID,
    label: 'Turn off minting for good',
    description: 'Nobody can mint it again.',
    offered: (token) => token.mintable,
    problem: (token, _fields, ctx) => mintingIsOff(token, ctx),
    message: (token, _fields, ctx) => ({typeUrl: '/bze.tokenfactory.MsgDisableMinting', value: {creator: ctx.dao.address, denom: token.denom}}),
});

const metadataForm = (fields: ActionFields) => ({name: fields.name ?? '', description: fields.description ?? ''});

/** The whole metadata an edit sends back. The token always has some: its denom is read from it. */
const editedMetadata = (token: AdminToken, fields: ActionFields, ctx: ActionContext) => buildUpdatedMetadata(
    token.metadata,
    {denom: token.denom, ticker: adminTokenTicker(token, ctx), decimals: adminTokenDecimals(token, ctx) ?? 0},
    metadataForm(fields),
);

/** Edit the name and the description. The chain replaces the whole metadata, so everything else goes back as it is. */
const tokenMetadataEntry = tokenEntry({
    id: TOKEN_METADATA_ID,
    label: 'Edit name and description',
    description: "The ticker can't change.",
    initial: (token) => ({name: token.metadata.name, description: token.metadata.description}),
    problem: (token, fields, ctx) => {
        const form = metadataForm(fields);
        // what else the token has goes back as it is: when the chain refuses that, no edit can pass
        const invalid = bankMetadataProblem(editedMetadata(token, fields, ctx));
        return validateTokenName(form.name)
            || validateTokenDescription(form.description)
            || checkTokenIdentity(form.name, '', [], token.denom).nameError
            || (invalid && `This can't be changed: the token's metadata on the chain is not valid (${invalid}).`)
            || (tokenMetadataChanges(token.metadata, form).length === 0 ? 'Change the name or the description: both are the same as today.' : undefined);
    },
    warnings: (token, fields, ctx) => (metadataForm(fields).name.trim() === token.metadata.name
        ? []
        : checkTokenIdentity(metadataForm(fields).name, '', ctx.listedTokens ?? [], token.denom).warnings),
    message: (token, fields, ctx) => ({
        typeUrl: '/bze.tokenfactory.MsgSetDenomMetadata',
        value: {
            creator: ctx.dao.address,
            metadata: editedMetadata(token, fields, ctx),
        },
    }),
});

export type BrandKitMode = 'edit' | 'remove';
export const brandKitMode = (fields: ActionFields): BrandKitMode => (fields.mode === 'remove' ? 'remove' : 'edit');

/** A kit as the form's fields: `font`, `light.background`, … */
export const brandKitToFields = (kit: DenomBranding): ActionFields => Object.fromEntries([
    ['font', kit.font],
    ...BRANDING_PALETTES.flatMap((palette) => BRANDING_COLOR_KEYS.map((key) => [`${palette}.${key}`, kit[palette][key]])),
]);

/** The kit the form holds, as typed (it may not be valid yet). */
export function brandKitFromFields(fields: ActionFields): DenomBranding {
    const colors = (palette: BrandingPalette): BrandingColors => ({
        background: fields[`${palette}.background`] ?? '',
        text: fields[`${palette}.text`] ?? '',
        primary: fields[`${palette}.primary`] ?? '',
        secondary: fields[`${palette}.secondary`] ?? '',
    });
    return {font: fields.font ?? '', light: colors('light'), dark: colors('dark')};
}

/** The first problem of a kit, naming its field. */
const brandKitError = (kit: DenomBranding): string | undefined => {
    const errors = validateDenomBranding(kit);
    if (errors.font) return errors.font;
    for (const palette of BRANDING_PALETTES) {
        for (const key of BRANDING_COLOR_KEYS) {
            const error = errors[`${palette}.${key}`];
            if (error) return `${brandingColorName(palette, key)}: ${error}`;
        }
    }
    return undefined;
};

/** The font and both palettes, always sent whole; `mode` "remove" sends no kit, which deletes the stored one. */
const tokenBrandKitEntry = tokenEntry({
    id: TOKEN_BRAND_KIT_ID,
    label: 'Edit brand kit',
    description: 'The font and colours apps show the token in.',
    initial: (token) => (token.brandKit ? {mode: 'edit', ...brandKitToFields(token.brandKit.kit ?? brandingFromTemplate(STARTING_BRANDING_TEMPLATE))} : {}),
    problem: (token, fields, ctx) => {
        const ticker = adminTokenTicker(token, ctx);
        if (!token.brandKit) return `The brand kit of ${ticker} could not be read. Try again in a moment.`;
        const {kit} = token.brandKit;
        if (brandKitMode(fields) === 'remove') return kit ? undefined : `${ticker} has no brand kit.`;
        const next = brandKitFromFields(fields);
        return brandKitError(next) ?? (sameBranding(next, kit) ? 'Change the font or a colour: the brand kit is the same as today.' : undefined);
    },
    message: (token, fields, ctx) => ({
        typeUrl: '/bze.tokenfactory.MsgSetDenomBranding',
        value: {creator: ctx.dao.address, denom: token.denom, branding: brandKitMode(fields) === 'remove' ? undefined : brandKitFromFields(fields)},
    }),
});

const feeForm = (fields: ActionFields): FeeSettings => ({
    communityPool: fields.communityPool ?? '',
    transferFeePct: fields.transferFeePct ?? '',
    gasSurchargePct: fields.gasSurchargePct ?? '',
});

/** The first problem of the fees that were touched: a value left as the token has it is never refused (it may be finer than the form takes). */
const touchedFeesError = (before: FeeSettings, after: FeeSettings): string => {
    const touched = (key: keyof FeeSettings) => after[key].trim() !== before[key];
    return (touched('transferFeePct') && transferFeeError(after.transferFeePct))
        || (touched('gasSurchargePct') && gasSurchargeError(after.gasSurchargePct))
        || (touched('communityPool') && communityPoolError(after.communityPool))
        || '';
};

/** The old → new of the fees typed so far; empty while a field has a problem or the token's fees are not known. */
export function tokenFeeChanges(fields: ActionFields, ctx: ActionContext) {
    const token = tokenOfFields(fields, ctx);
    const before = token && adminTokenFees(token);
    const after = feeForm(fields);
    return !before || touchedFeesError(before, after) ? [] : feeSettingChanges(before, after);
}

/** The three fee settings. The message carries all of them, so an untouched one is sent exactly as the token has it. */
const tokenFeesEntry = tokenEntry({
    id: TOKEN_FEES_ID,
    label: 'Fees and community pool',
    description: 'The transfer fee, the gas surcharge and who receives them.',
    initial: (token) => {
        const fees = adminTokenFees(token);
        return fees ? {...fees} : {};
    },
    problem: (token, fields, ctx) => {
        const before = adminTokenFees(token);
        if (!before) return `The fees of ${adminTokenTicker(token, ctx)} could not be read. Try again in a moment.`;
        const after = feeForm(fields);
        return touchedFeesError(before, after)
            || (feeSettingChanges(before, after).length === 0 ? 'Change a setting: all three are the same as today.' : undefined);
    },
    message: (token, fields, ctx) => ({typeUrl: '/bze.tokenfactory.MsgSetDenomConfig', value: denomConfigValue(ctx.dao.address, token.denom, feeForm(fields))}),
});

const changeAdmin = (token: AdminToken, ctx: ActionContext, newAdmin: string): EncodeObject =>
    ({typeUrl: '/bze.tokenfactory.MsgChangeAdmin', value: {creator: ctx.dao.address, denom: token.denom, newAdmin}});

/** Hand the token to another account. It takes effect at once: the chain asks nobody to accept. */
const tokenTransferEntry = tokenEntry({
    id: TOKEN_TRANSFER_ID,
    label: 'Transfer token admin',
    description: 'Hand the token to a wallet or another DAO.',
    initial: () => ({newAdmin: ''}),
    problem: (token, fields, ctx) => {
        const already = `This DAO is already the admin of ${adminTokenTicker(token, ctx)}.`;
        return nomineeProblem((fields.newAdmin ?? '').trim(), {daoAddress: ctx.dao.address, adminAddress: ctx.dao.address, isDao: already, isAdmin: already});
    },
    message: (token, fields, ctx) => changeAdmin(token, ctx, fields.newAdmin.trim().toLowerCase()),
});

/** Give the token up: an empty admin, which also turns minting off for good. */
const tokenRenounceEntry = tokenEntry({
    id: TOKEN_RENOUNCE_ID,
    label: 'Renounce token admin',
    description: 'Ends minting for good, and every other change.',
    problem: () => undefined,
    message: (token, _fields, ctx) => changeAdmin(token, ctx, ''),
});

/** The token actions, in the order the picker lists them. */
export const TOKEN_ENTRIES: readonly ActionEntry[] = [
    tokenMintEntry,
    tokenBurnEntry,
    tokenStopMintingEntry,
    tokenMetadataEntry,
    tokenBrandKitEntry,
    tokenFeesEntry,
    tokenTransferEntry,
    tokenRenounceEntry,
];

export const TOKEN_ACTION_IDS: readonly string[] = TOKEN_ENTRIES.map((e) => e.id);

/** A form's starting fields. A token action starts from the token `denom` names, not from the DAO's first one. */
export const startingFields = (entry: ActionEntry, ctx: ActionContext, denom?: string): ActionFields =>
    entry.initialFields(denom !== undefined && TOKEN_ACTION_IDS.includes(entry.id) ? onlyToken(ctx, denom) : ctx);

/** Where a token form starts at this place of the list; undefined for any other action, or a token the DAO does not have there. */
const startOf = (type: string, fields: ActionFields, ctx: ActionContext): ActionFields | undefined => {
    const entry = TOKEN_ENTRIES.find((e) => e.id === type);
    return entry && tokenOfFields(fields, ctx) ? startingFields(entry, ctx, fields.denom) : undefined;
};

/**
 * What a draft keeps of a form's fields: the token, and only the values that differ from what the token has at this
 * place of the list. The rest is filled in again when the action is built or shown (`formFields`), so a value nobody
 * touched follows the token: an earlier action that is added, moved or removed, or a transaction that landed.
 * `whole` marks a form filled in one go (a brand template): every value was picked, so all are kept.
 */
export function ownFields(type: string, fields: ActionFields, ctx: ActionContext): ActionFields {
    const start = fields.whole ? undefined : startOf(type, fields, ctx);
    return start ? Object.fromEntries(Object.entries(fields).filter(([key, value]) => key === 'denom' || value !== start[key])) : fields;
}

/** A draft's fields as its form shows them: what was typed over what the token has at this place of the list. */
export const formFields = (type: string, fields: ActionFields, ctx: ActionContext): ActionFields => ({...startOf(type, fields, ctx), ...fields});

/** One of the DAO's tokens in the picker, with the actions offered for it. */
export interface TokenActionGroup {
    denom: string;
    /** "Token · ALPHA". */
    title: string;
    entries: ActionEntry[];
}

/** The picker's token groups, one per token the DAO is the admin of: picking a row is also choosing the token. */
export function tokenActionGroups(ctx: ActionContext): TokenActionGroup[] {
    const tokens = tokensOf(ctx).map((token) => ({denom: token.denom, ticker: adminTokenTicker(token, ctx)}));
    return tokens.map(({denom, ticker}) => {
        // two tokens can share a ticker: the denom tells them apart
        const shared = tokens.filter((t) => t.ticker === ticker).length > 1;
        return {
            denom,
            title: `Token · ${ticker}${shared ? ` (${truncateDenom(denom)})` : ''}`,
            entries: TOKEN_ENTRIES.filter((e) => e.available(ctx.dao, onlyToken(ctx, denom))),
        };
    });
}
