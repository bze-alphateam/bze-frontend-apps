import type {DescriptorTable} from './descriptor-types';

/** One message type the builder offers. */
export interface MsgTypeOption {
    typeUrl: string;
    /** "Token factory: change admin". */
    name: string;
    /** "Token factory". */
    module: string;
    /** One of the types most DAOs need: listed first. */
    common: boolean;
}

/** The settle message can never run as a DAO action (`parseCustomMessage` refuses it), so it is not offered. */
const NEVER_OFFERED = new Set(['/bze.dao.MsgSettleProposal']);

/** The module of a proto package, in words. */
const MODULE_NAMES: Record<string, string> = {
    tokenfactory: 'Token factory',
    tradebin: 'DEX',
    rewards: 'Rewards',
    burner: 'Burner',
    cointrunk: 'CoinTrunk',
    dao: 'DAO',
    guardian: 'Guardian',
    bank: 'Bank',
    staking: 'Staking',
    distribution: 'Distribution',
    gov: 'Governance',
    authz: 'Authz',
    feegrant: 'Fee grant',
    circuit: 'Circuit breaker',
    transfer: 'IBC transfer',
    ratelimit: 'Rate limit',
};

/** The types a DAO runs most, in this order, with the words people use for them. */
const COMMON: [string, string][] = [
    ['/cosmos.bank.v1beta1.MsgSend', 'send tokens'],
    ['/cosmos.bank.v1beta1.MsgMultiSend', 'send tokens to several addresses'],
    ['/cosmos.staking.v1beta1.MsgDelegate', 'delegate'],
    ['/cosmos.staking.v1beta1.MsgUndelegate', 'undelegate'],
    ['/cosmos.staking.v1beta1.MsgBeginRedelegate', 'redelegate'],
    ['/cosmos.distribution.v1beta1.MsgWithdrawDelegatorReward', 'claim staking rewards'],
    ['/cosmos.gov.v1.MsgVote', 'vote on a chain proposal'],
    ['/bze.tokenfactory.MsgChangeAdmin', 'change admin'],
    ['/bze.tokenfactory.MsgMint', 'mint'],
    ['/bze.tokenfactory.MsgBurn', 'burn'],
    ['/bze.rewards.MsgCreateStakingReward', 'create a staking reward'],
    ['/bze.rewards.MsgUpdateParams', 'update params'],
    ['/ibc.applications.transfer.v1.MsgTransfer', 'send over IBC'],
];
const COMMON_NAMES = new Map(COMMON);

const PACKAGE_WORDS = new Set(['cosmos', 'bze', 'ibc', 'applications', 'base']);
const isVersion = (part: string) => /^v\d+((alpha|beta)\d+)?$/.test(part);

/** The module of a type URL ("/bze.guardian.v1.MsgHaltChain" → "Guardian"). */
const moduleOf = (typeUrl: string): string => {
    const parts = typeUrl.slice(1).split('.');
    parts.pop();
    const key = parts.filter((p) => !PACKAGE_WORDS.has(p) && !isVersion(p)).pop() ?? parts[0] ?? '';
    return MODULE_NAMES[key] ?? (key ? key.charAt(0).toUpperCase() + key.slice(1) : 'Other');
};

/** "MsgChangeAdmin" → "change admin"; "MsgSetDenomMetadata" → "set denom metadata"; "MsgUnhaltDenoms" → "unhalt denoms". */
const wordsOf = (message: string): string =>
    message.replace(/^Msg/, '').replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2').toLowerCase();

/** A readable name for any type URL: the common ones have their own words, the rest are derived from the message name. */
export function msgTypeName(typeUrl: string): string {
    const message = typeUrl.split('.').pop() ?? typeUrl;
    return `${moduleOf(typeUrl)}: ${COMMON_NAMES.get(typeUrl) ?? wordsOf(message)}`;
}

/**
 * Every registered type the table describes, as the builder lists them: the common ones first in their own
 * order, then the others by name. `registered` is the signing client's list, so a type without a codec is
 * never offered even if the table still has it.
 */
export function builderTypeOptions(table: DescriptorTable, registered: string[]): MsgTypeOption[] {
    const known = registered.filter((u) => !NEVER_OFFERED.has(u) && table.types[u] !== undefined);
    const option = (typeUrl: string): MsgTypeOption => ({typeUrl, name: msgTypeName(typeUrl), module: moduleOf(typeUrl), common: COMMON_NAMES.has(typeUrl)});
    const common = COMMON.map(([u]) => u).filter((u) => known.includes(u)).map(option);
    const rest = known.filter((u) => !COMMON_NAMES.has(u)).map(option).sort((a, b) => a.name.localeCompare(b.name) || a.typeUrl.localeCompare(b.typeUrl));
    return [...common, ...rest];
}

/** The options matching every word of the query, in the type URL or the readable name (case ignored); all of them for an empty query. */
export function searchTypeOptions(options: MsgTypeOption[], query: string): MsgTypeOption[] {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    if (words.length === 0) return options;
    return options.filter((o) => {
        const hay = `${o.name} ${o.typeUrl}`.toLowerCase();
        return words.every((w) => hay.includes(w));
    });
}
