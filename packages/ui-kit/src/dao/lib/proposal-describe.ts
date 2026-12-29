import BigNumber from 'bignumber.js';
import type {MetadataSDKType} from '@bze/bzejs/cosmos/bank/v1beta1/bank';
import {oneCoinOf} from '../../utils/coins';
import {ratioAtomics} from '../../utils/dao/tally';
import {rulesPresetName} from '../../utils/dao/create';
import {truncateDenom} from '../../utils/denom';
import type {DenomBranding} from '../../types/branding';
import {readDenomBranding} from '../../utils/branding';
import {onlyTextsChange} from '../../utils/token/metadata';
import {ratioToPct, type FeeSettings} from '../../utils/token/fees';
import type {DaoCoin, DaoProposalMessage, DaoType} from '../../types/dao';
import {MAX_EXECUTION_DEPTH} from './actions/execution';
import {formatDuration, formatRatio} from './format';
import {fieldName} from './dao-history';
import {sourceName} from './dao-voters';
import {secondsOf} from './dao-rules';
import {snakeKeys, type PinnedConfig} from './proposal-model';

// What a proposal does if it passes: each message read into an action the page draws in plain words.
// The messages run as the DAO. The readers know the bank send, the x/dao self-management messages and the
// tokenfactory messages a token's admin signs (mint, burn, turn off minting, metadata, brand kit, fees, change admin); a message none of
// them knows stays a raw JSON block. Everything read here is untrusted chain text: it is
// only ever turned into strings, never into markup.

export interface ConfigChange {
    field: string;
    label: string;
    /** The value before, in words; null when the DAO's rules at submission are not known. */
    before: string | null;
    after: string;
}

export type MsgAction =
    /** `subDao` is the id of the sub-DAO an admin execute runs the send as; null for a send of this DAO's own proposal. */
    | {type: 'send'; from: string; to: string; amount: DaoCoin[]; fromDao: boolean; subDao: string | null}
    | {type: 'update_config'; changes: ConfigChange[]; unchanged: boolean}
    | {type: 'update_metadata'; name: string; description: string}
    | {type: 'update_members'; add: string[]; remove: string[]}
    /** `drToken` is the name for people (the ticker) of the Denom Reward's token `drDenom`; both '' without one. */
    | {type: 'update_electorate'; srIds: string[]; drDenom: string; drToken: string}
    /** `daoId` is the DAO whose admin changes: the DAO itself for its own proposal, else the sub-DAO or the nominating DAO. */
    | {type: 'nominate_admin'; daoId: string; nominee: string; toVoters: boolean}
    | {type: 'withdraw_nomination'; daoId: string}
    | {type: 'accept_admin'; daoId: string; nominee: string}
    | {type: 'admin_execute'; daoId: string; actions: MsgAction[]}
    /**
     * A MsgCreateDao whose creator and admin are the DAO that runs it: a SubDAO. `parent` is that DAO's account,
     * `members` / `sources` count the voters (0 / 0: a Stakers SubDAO with none yet), `rules` the preset's name.
     */
    | {type: 'create_sub_dao'; parent: string; name: string; daoType: DaoType; members: number; sources: number; rules: string}
    /** Tokenfactory: `token` is the token's name for people (its ticker); `newAdmin` is '' when the admin gives the token up for good. */
    | {type: 'token_change_admin'; denom: string; token: string; newAdmin: string}
    /** The chain mints to the signer (`to`): the DAO, or the SubDAO (`subDao`, its id) an admin execute runs it as. */
    | {type: 'token_mint'; coin: DaoCoin; to: string; subDao: string | null}
    /** The chain burns from the signer's own balance (`from`); `subDao` as for a mint. */
    | {type: 'token_burn'; coin: DaoCoin; from: string; subDao: string | null}
    /** Minting ends for good: the chain has no message that turns it on again. */
    | {type: 'token_disable_minting'; denom: string; token: string}
    /** The token's three fee settings, all replaced (the rates as percents). */
    | {type: 'token_set_fees'; denom: string; token: string; fees: FeeSettings}
    /** The token's brand kit is replaced; null removes it. */
    | {type: 'token_set_branding'; denom: string; token: string; branding: DenomBranding | null}
    /** The token's whole metadata is replaced by these values. `uri` is untrusted text: shown, never loaded or linked. */
    /** `textsOnly`: compared with what the token has now, only its name and description change. Left out, it may change more, or what it has now is not known. */
    | {type: 'token_set_metadata'; denom: string; token: string; name: string; symbol: string; description: string; uri: string; textsOnly?: true}
    | {type: 'other'; typeUrl: string; title: string; json: string};

export interface DescribeContext {
    /** The DAO's own account, to tell "from the DAO" from a send of someone else's funds. */
    daoAddress: string | null;
    /** The rules pinned at submission: what a config update changes. Null when unknown. */
    before: PinnedConfig | null;
    formatCoin: (coin: DaoCoin) => string;
    /** The rules a DAO has now, by id, for a rules change a sub-DAO runs inside an admin execute; null for one that is not known. */
    beforeOf?: (daoId: string) => PinnedConfig | null;
    /** A token's ticker by denom, for the token messages and a Denom Reward source; left out, the denom is shortened. */
    tickerOf?: (denom: string) => string;
    /** The metadata a token has now, by denom, to tell what a message that replaces it changes; null or undefined when it is not known. */
    metadataOf?: (denom: string) => MetadataSDKType | null | undefined;
}

/** Nested `MsgAdminExecute` stop being read here at the chain's own depth limit; deeper ones are raw JSON. */
export const MAX_NESTING = MAX_EXECUTION_DEPTH;

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

const str = (v: unknown): string => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '');

const strings = (v: unknown): string[] => (Array.isArray(v) ? v.map(str).filter(Boolean) : []);

const field = (body: Record<string, unknown>, name: string): unknown => snakeKeys(body)[name];

const coinsOf = (v: unknown): DaoCoin[] =>
    Array.isArray(v)
        ? v.flatMap((c) => (isObject(c) && typeof c.denom === 'string' && (typeof c.amount === 'string' || typeof c.amount === 'number')
            ? [{denom: c.denom, amount: String(c.amount)}]
            : []))
        : [];

/** A metadata message's fields; one left out is the chain's default. */
export const metadataFrom = (m: Record<string, unknown>): MetadataSDKType => ({
    name: str(m.name),
    symbol: str(m.symbol),
    description: str(m.description),
    base: str(m.base),
    display: str(m.display),
    uri: str(m.uri),
    uri_hash: str(m.uri_hash),
    denom_units: (Array.isArray(m.denom_units) ? m.denom_units.filter(isObject) : []).map((u) => ({denom: str(u.denom), exponent: Number(u.exponent ?? 0), aliases: strings(u.aliases)})),
});

/** A chain ratio ("0.010000000000000000") as a percent ("1"); null when it is not one. */
const percentOf = (v: unknown): string | null => (typeof v === 'string' && /^\d+(\.\d+)?$/.test(v) ? ratioToPct(new BigNumber(v)) : null);

/** "Msg" type URL to words: `/cosmos.bank.v1beta1.MsgMultiSend` → "Multi send". */
export function titleOfType(typeUrl: string): string {
    const name = (typeUrl.split(/[./]/).pop() ?? typeUrl).replace(/^Msg/, '').replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase().trim();
    return name ? name[0].toUpperCase() + name.slice(1) : typeUrl || 'Unknown action';
}

const DESTINATION_TEXT: Record<string, string> = {BURN: 'burned', TREASURY: "sent to the DAO's treasury"};
const POLICY_TEXT: Record<string, string> = {
    ALWAYS: 'refunded whatever the result',
    ONLY_PASSED: 'refunded only when the proposal passes',
    NEVER: 'never refunded',
};

const durationSecondsOf = (v: unknown): number | null => {
    if (typeof v === 'string') return secondsOf(v);
    if (isObject(v)) {
        const s = Number(v.seconds ?? 0);
        return Number.isFinite(s) ? s : null;
    }
    return null;
};

/** One config value in words, the way the rules panel says it. */
export function configValueText(fieldKey: string, value: unknown, formatCoin: (c: DaoCoin) => string): string {
    switch (fieldKey) {
        case 'min_quorum': case 'threshold': case 'expedite_quorum': case 'expedite_threshold':
            return typeof value === 'string' && /^\d+(\.\d{1,18})?$/.test(value) ? formatRatio(value) : str(value);
        case 'voting_period': case 'expedited_period': {
            const s = durationSecondsOf(value);
            return s === null ? str(value) : formatDuration(s);
        }
        case 'allow_expedite':
            return value === true ? 'On' : 'Off';
        case 'open_submission':
            return value === true ? 'Anyone' : 'Members or voters only';
        case 'proposal_cost': case 'proposal_deposit': {
            const [coin] = coinsOf([value]);
            return coin && /[1-9]/.test(coin.amount) ? formatCoin(coin) : 'None';
        }
        case 'deposit_refund_policy':
            return POLICY_TEXT[str(value)] ?? str(value);
        case 'cost_destination': case 'kept_deposit_destination':
            return DESTINATION_TEXT[str(value)] ?? str(value);
        default:
            return str(value) || JSON.stringify(value);
    }
}

/** What the chain reads for a field the JSON leaves out (proto3 defaults). */
const DEFAULTS: Record<string, unknown> = {
    min_quorum: '0', threshold: '0', voting_period: '0s', allow_expedite: false, expedited_period: '0s',
    expedite_quorum: '0', expedite_threshold: '0', open_submission: false, proposal_cost: null, proposal_deposit: null,
    deposit_refund_policy: 'ALWAYS', cost_destination: 'BURN', kept_deposit_destination: 'BURN',
};

const UNKNOWN_WHEN_NULL = ['deposit_refund_policy', 'cost_destination', 'kept_deposit_destination'];

const CONFIG_KEYS: string[] = [
    'min_quorum', 'threshold', 'voting_period', 'allow_expedite', 'expedited_period', 'expedite_quorum', 'expedite_threshold',
    'open_submission', 'proposal_cost', 'proposal_deposit', 'deposit_refund_policy', 'cost_destination', 'kept_deposit_destination',
];

/** A config value reduced to one comparable string, so "0.5" and "0.500000000000000000" are the same. */
const canonical = (key: string, value: unknown): string => {
    switch (key) {
        case 'min_quorum': case 'threshold': case 'expedite_quorum': case 'expedite_threshold':
            try {
                return ratioAtomics(str(value)).toString();
            } catch {
                return str(value);
            }
        case 'voting_period': case 'expedited_period':
            return String(durationSecondsOf(value) ?? str(value));
        case 'proposal_cost': case 'proposal_deposit': {
            const [coin] = coinsOf([value]);
            return coin && /[1-9]/.test(coin.amount) ? `${coin.denom}:${BigInt(coin.amount)}` : 'none';
        }
        default:
            return String(value);
    }
};

function describeConfig(body: Record<string, unknown>, ctx: DescribeContext): MsgAction {
    const rawAfter = field(body, 'config');
    const after = isObject(rawAfter) ? snakeKeys(rawAfter) : {};
    const before = ctx.before ? (ctx.before as unknown as Record<string, unknown>) : null;
    const changes: ConfigChange[] = [];

    for (const key of CONFIG_KEYS) {
        if (!(key in after) && !before) continue;
        // an omitted field is its default, as on the chain
        const next = key in after ? after[key] : DEFAULTS[key];
        // without the rules at submission every given field is listed; with them only the ones that differ
        // a money rule the pinned copy does not know is unknown, never its default
        const unknownBefore = !!before && UNKNOWN_WHEN_NULL.includes(key) && before[key] === null;
        if (before && !unknownBefore && canonical(key, before[key] ?? DEFAULTS[key]) === canonical(key, next)) continue;
        changes.push({
            field: key,
            label: fieldName(key),
            before: before ? (unknownBefore ? 'unknown' : configValueText(key, before[key] ?? DEFAULTS[key], ctx.formatCoin)) : null,
            after: configValueText(key, next, ctx.formatCoin),
        });
    }
    return {type: 'update_config', changes, unchanged: !!before && changes.length === 0};
}

/** The DAO type of a message body: the REST name or the codec's number (0, or left out, is a member list). */
const daoTypeOf = (v: unknown): DaoType | null => {
    if (v === 'DAO_TYPE_STAKE' || v === 1) return 'DAO_TYPE_STAKE';
    if (v === 'DAO_TYPE_STATIC_LIST' || v === 0 || v === undefined) return 'DAO_TYPE_STATIC_LIST';
    return null;
};

/** The preset name of a config as the chain or the codec writes it; "Custom rules" when it matches none or cannot be read. */
function presetOf(config: unknown): string {
    if (!isObject(config)) return 'Custom rules';
    const c = snakeKeys(config);
    const seconds = durationSecondsOf(c.voting_period);
    try {
        return rulesPresetName({
            min_quorum: str(c.min_quorum) || '0',
            threshold: str(c.threshold) || '0',
            voting_period: `${seconds ?? 0}s`,
            allow_expedite: c.allow_expedite === true,
            expedite_quorum: str(c.expedite_quorum) || '0',
            expedite_threshold: str(c.expedite_threshold) || '0',
        });
    } catch {
        return 'Custom rules';
    }
}

/** A MsgCreateDao as "Create a SubDAO" when the DAO running it is creator and admin; else null (it stays a raw message). */
function describeCreate(body: Record<string, unknown>, ctx: DescribeContext): MsgAction | null {
    const creator = str(field(body, 'creator'));
    const admin = str(field(body, 'admin'));
    const daoType = daoTypeOf(field(body, 'type'));
    // inside an admin execute the account is the SubDAO's, which is not known here: creator = admin is the test then
    if (!creator || creator !== admin || !daoType || (ctx.daoAddress !== null && creator !== ctx.daoAddress)) return null;
    const e = field(body, 'electorate');
    const electorate = isObject(e) ? snakeKeys(e) : {};
    return {
        type: 'create_sub_dao',
        parent: creator,
        name: str(field(body, 'name')),
        daoType,
        members: strings(field(body, 'members')).length,
        sources: strings(electorate.sr_ids).length + (str(electorate.dr_denom) ? 1 : 0),
        rules: presetOf(field(body, 'config')),
    };
}

/** "Stakers · no voters yet · Simple majority": the type, the voters and the rules of a SubDAO being created. */
export function subDaoSummary(action: Extract<MsgAction, {type: 'create_sub_dao'}>): string {
    const stake = action.daoType === 'DAO_TYPE_STAKE';
    const voters = stake
        ? action.sources === 0 ? 'no voters yet' : `${action.sources} reward${action.sources === 1 ? '' : 's'}`
        : `${action.members} member${action.members === 1 ? '' : 's'}`;
    return [stake ? 'Stakers' : 'Member list', voters, action.rules].join(' · ');
}

/** The sources an electorate change sets, in words: "Compounded reward of HONEY, Simple reward #17", in the order of the Who votes board. */
export function electorateSummary(action: Extract<MsgAction, {type: 'update_electorate'}>): string {
    const names = [
        ...(action.drDenom ? [`${sourceName({kind: 'dr'})} of ${action.drToken}`] : []),
        ...action.srIds.map((id) => sourceName({kind: 'sr', id})),
    ];
    return names.length === 0 ? 'No sources: nobody would be able to vote.' : names.join(', ');
}

/** One message as an action. `depth` counts the `MsgAdminExecute` levels already entered. */
export function describeMessage(msg: DaoProposalMessage, ctx: DescribeContext, depth = 0, subDao: string | null = null): MsgAction {
    const typeUrl = str(msg['@type']);
    const body = msg as Record<string, unknown>;
    const raw = (): MsgAction => ({type: 'other', typeUrl, title: titleOfType(typeUrl), json: JSON.stringify(msg, null, 2)});
    const tickerOf = ctx.tickerOf ?? truncateDenom;

    switch (typeUrl) {
        case '/cosmos.bank.v1beta1.MsgSend': {
            const from = str(field(body, 'from_address'));
            return {type: 'send', from, to: str(field(body, 'to_address')), amount: coinsOf(field(body, 'amount')), fromDao: !!ctx.daoAddress && from === ctx.daoAddress, subDao};
        }
        case '/bze.dao.MsgUpdateDaoConfig':
            return describeConfig(body, ctx);
        case '/bze.dao.MsgUpdateMetadata':
            return {type: 'update_metadata', name: str(field(body, 'name')), description: str(field(body, 'description'))};
        case '/bze.dao.MsgUpdateMembers':
            return {type: 'update_members', add: strings(field(body, 'add')), remove: strings(field(body, 'remove'))};
        case '/bze.dao.MsgUpdateElectorate': {
            const e = field(body, 'electorate');
            const electorate = isObject(e) ? snakeKeys(e) : {};
            const drDenom = str(electorate.dr_denom);
            return {type: 'update_electorate', srIds: strings(electorate.sr_ids), drDenom, drToken: drDenom ? tickerOf(drDenom) : ''};
        }
        case '/bze.dao.MsgNominateAdmin': {
            const nominee = str(field(body, 'nominee'));
            return {type: 'nominate_admin', daoId: str(field(body, 'dao_id')), nominee, toVoters: nominee === ''};
        }
        case '/bze.dao.MsgWithdrawAdminNomination':
            return {type: 'withdraw_nomination', daoId: str(field(body, 'dao_id'))};
        case '/bze.dao.MsgAcceptAdminNomination':
            return {type: 'accept_admin', daoId: str(field(body, 'dao_id')), nominee: str(field(body, 'nominee'))};
        case '/bze.dao.MsgCreateDao':
            return describeCreate(body, ctx) ?? raw();
        case '/bze.tokenfactory.MsgChangeAdmin': {
            const denom = str(field(body, 'denom'));
            if (!denom) return raw();
            return {type: 'token_change_admin', denom, token: tickerOf(denom), newAdmin: str(field(body, 'new_admin'))};
        }
        case '/bze.tokenfactory.MsgMint': {
            const coin = oneCoinOf(field(body, 'coins'));
            return coin ? {type: 'token_mint', coin, to: str(field(body, 'creator')), subDao} : raw();
        }
        case '/bze.tokenfactory.MsgBurn': {
            const coin = oneCoinOf(field(body, 'coins'));
            return coin ? {type: 'token_burn', coin, from: str(field(body, 'creator')), subDao} : raw();
        }
        case '/bze.tokenfactory.MsgDisableMinting': {
            const denom = str(field(body, 'denom'));
            return denom ? {type: 'token_disable_minting', denom, token: tickerOf(denom)} : raw();
        }
        case '/bze.tokenfactory.MsgSetDenomConfig': {
            const denom = str(field(body, 'denom'));
            const transferFeePct = percentOf(field(body, 'transfer_fee'));
            const gasSurchargePct = percentOf(field(body, 'gas_surcharge'));
            // a rate that cannot be read is never shown as 0
            if (!denom || transferFeePct === null || gasSurchargePct === null) return raw();
            return {type: 'token_set_fees', denom, token: tickerOf(denom), fees: {communityPool: str(field(body, 'community_pool')), transferFeePct, gasSurchargePct}};
        }
        case '/bze.tokenfactory.MsgSetDenomBranding': {
            const denom = str(field(body, 'denom'));
            const kit = field(body, 'branding');
            const branding = readDenomBranding(kit);
            // no kit removes the stored one; a kit that cannot be read must not look like that
            if (!denom || (!branding && kit !== undefined && kit !== null)) return raw();
            return {type: 'token_set_branding', denom, token: tickerOf(denom), branding};
        }
        case '/bze.tokenfactory.MsgSetDenomMetadata': {
            const m = field(body, 'metadata');
            if (!isObject(m)) return raw();
            const metadata = metadataFrom(snakeKeys(m));
            const denom = metadata.base;
            if (!denom) return raw();
            const current = ctx.metadataOf?.(denom);
            return {
                type: 'token_set_metadata', denom, token: tickerOf(denom), name: metadata.name, symbol: metadata.symbol,
                description: metadata.description, uri: metadata.uri, ...(current && onlyTextsChange(current, metadata) ? {textsOnly: true as const} : {}),
            };
        }
        case '/bze.dao.MsgAdminExecute': {
            if (depth + 1 >= MAX_NESTING) return raw();
            const inner = field(body, 'msgs');
            const msgs = Array.isArray(inner) ? inner.filter((m): m is DaoProposalMessage => isObject(m) && typeof m['@type'] === 'string') : [];
            // a sub-DAO runs the inner messages as itself: its account is not this DAO's
            const daoId = str(field(body, 'dao_id'));
            return {type: 'admin_execute', daoId, actions: msgs.map((m) => describeMessage(m, {...ctx, daoAddress: null, before: ctx.beforeOf?.(daoId) ?? null}, depth + 1, daoId))};
        }
        default:
            return raw();
    }
}

/** What a proposal does, one action per message; an empty list is a text-only proposal. */
export const describeMessages = (msgs: readonly DaoProposalMessage[], ctx: DescribeContext): MsgAction[] =>
    msgs.map((m) => describeMessage(m, ctx));

/** Every DAO the actions name by number (nominations, admin executes and what they run), once each, in order. */
export function daoIdsOf(actions: readonly MsgAction[]): string[] {
    const ids: string[] = [];
    const visit = (action: MsgAction) => {
        const id = action.type === 'send' ? action.subDao
            : action.type === 'nominate_admin' || action.type === 'withdraw_nomination' || action.type === 'accept_admin' || action.type === 'admin_execute' ? action.daoId
                : null;
        if (id && !ids.includes(id)) ids.push(id);
        if (action.type === 'admin_execute') action.actions.forEach(visit);
    };
    actions.forEach(visit);
    return ids;
}

/** The tokens whose metadata the actions replace, once each. */
export function metadataDenomsOf(actions: readonly MsgAction[]): string[] {
    const denoms = actions.flatMap((a): string[] => (a.type === 'token_set_metadata' ? [a.denom] : a.type === 'admin_execute' ? metadataDenomsOf(a.actions) : []));
    return [...new Set(denoms)];
}
