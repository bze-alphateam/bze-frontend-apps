import type {Dao, DaoCoin} from '../../../types/dao';
import {truncateAddress} from '../../../utils/address';
import {brandingFont} from '../../../utils/branding';
import {feeSettingChanges} from '../../../utils/token/fees';
import {feeValueText, supplyChangeText, type TokenFacts} from '../actions/token-text';
import {subDaoSummary, type MsgAction} from '../proposal-describe';

const n = (value: number): string => value.toLocaleString('en-US');

/**
 * The size line under the actions, only when it has something to say: nothing while the packed messages are
 * under 80 % of `max_proposal_bytes`, a warning from there, and the danger line once the bytes or the action
 * count (`max_msgs_per_proposal`) are over the limit.
 */
export function sizeLine(size: number, maxBytes: number, count: number, maxActions: number): {level: 'ok' | 'near' | 'over'; text: string | null} {
    if (size > maxBytes) return {level: 'over', text: `${n(size)} of ${n(maxBytes)} bytes: remove an action or make one smaller`};
    if (count > maxActions) return {level: 'over', text: `${n(count)} of ${n(maxActions)} actions: remove an action`};
    // 80 %, in integers so exactly 80 % warns
    if (maxBytes > 0 && size * 5 >= maxBytes * 4) return {level: 'near', text: `Actions are near the size limit (${n(size)} of ${n(maxBytes)} bytes).`};
    return {level: 'ok', text: null};
}

/** The picker's subtitle: "<DAO> · Member list · governs itself". */
export function pickerSubtitle(dao: Pick<Dao, 'name' | 'type' | 'admin' | 'address'>): string {
    const type = dao.type === 'DAO_TYPE_STAKE' ? 'Stakers' : 'Member list';
    return `${dao.name} · ${type} · ${dao.admin === dao.address ? 'governs itself' : 'has an admin'}`;
}

/** What accepting another DAO's nomination means, in the one line of its cards (F7): "Proposals of <Y> will act for <X>, its treasury included." */
export const acceptLine = (nominee: string, nominating: string): string => `Proposals of ${nominee} will act for ${nominating}, its treasury included.`;

export type TokenAction = Extract<MsgAction, {type: 'token_change_admin' | 'token_mint' | 'token_burn' | 'token_disable_minting' | 'token_set_fees' | 'token_set_branding' | 'token_set_metadata'}>;

export const isTokenAction = (action: MsgAction): action is TokenAction => action.type.startsWith('token_');

/** The token a token message is about. */
export const tokenDenomOf = (action: TokenAction): string => ('coin' in action ? action.coin.denom : action.denom);

/**
 * A token message's title, the same on the proposal page and in the composer: "Mint 5,000 HONEY to the DAO",
 * "Burn 5,000 HONEY from the DAO", "Make <account> the admin of HONEY". `who` names an account, `daoName` the
 * SubDAO a message runs as (its account is named when left out).
 */
export function tokenTitle(action: TokenAction, formatCoin: (coin: DaoCoin) => string, who: (address: string) => string, daoName?: (id: string) => string): string {
    const signer = (subDao: string | null, address: string) => (subDao === null ? 'the DAO' : daoName?.(subDao) ?? who(address));
    switch (action.type) {
        case 'token_change_admin':
            return action.newAdmin ? `Make ${who(action.newAdmin)} the admin of ${action.token}` : `Give up the admin of ${action.token}`;
        case 'token_mint':
            return `Mint ${formatCoin(action.coin)} to ${signer(action.subDao, action.to)}`;
        case 'token_burn':
            return `Burn ${formatCoin(action.coin)} from ${signer(action.subDao, action.from)}`;
        case 'token_disable_minting':
            return `Turn off minting of ${action.token} for good`;
        case 'token_set_fees':
            return `Change ${action.token}'s fees`;
        case 'token_set_branding':
            return `${action.branding ? 'Change' : 'Remove'} ${action.token}'s brand kit`;
        case 'token_set_metadata':
            return action.textsOnly ? `Change ${action.token}'s name and description` : `Change ${action.token}'s name / logo / description`;
    }
}

/**
 * The line under a token message's title; null when the title says it all. `facts` is what the token is now:
 * with it a mint says the supply before and after, and the fees only what changes.
 */
export function tokenDetail(action: TokenAction, facts?: TokenFacts): string | null {
    switch (action.type) {
        case 'token_change_admin':
            return action.newAdmin ? `The DAO leaves ${action.token}'s page` : 'Ends minting for good, and every other change';
        case 'token_mint':
            return facts?.supply && facts.decimals !== null ? `Supply ${supplyChangeText(facts.supply, action.coin.amount, facts.decimals)}` : null;
        case 'token_burn':
            return null;
        case 'token_disable_minting':
            return 'Nobody can mint it again';
        case 'token_set_fees': {
            const changes = facts?.fees ? feeSettingChanges(facts.fees, action.fees) : [];
            if (changes.length > 0) return changes.map((c) => `${c.label} ${feeValueText(c.key, c.from)} → ${feeValueText(c.key, c.to)}`).join(' · ');
            const {communityPool, transferFeePct, gasSurchargePct} = action.fees;
            return [
                `Transfer fee ${transferFeePct}%`,
                `Gas surcharge ${gasSurchargePct}%`,
                communityPool ? `Community pool ${truncateAddress(communityPool)}` : 'No community pool',
            ].join(' · ');
        }
        case 'token_set_branding':
            return action.branding ? `${brandingFont(action.branding.font)?.label ?? action.branding.font} · light and dark colours` : null;
        case 'token_set_metadata':
            if (!action.textsOnly) return "It replaces the token's whole metadata";
            return action.name ? `Name: ${action.name}` : null;
    }
}

/** A piece of an action card's detail line; `strong` pieces are bold. */
export interface Segment {
    text: string;
    strong?: boolean;
}

export interface CardTextContext {
    formatCoin: (coin: DaoCoin) => string;
    /** The connected wallet: its address reads "(you)". */
    wallet: string | null;
    /** A label for an address (the DAO's own name), if one is known. */
    nameOf: (address: string) => string | undefined;
    /** The name of a DAO a message names by number. */
    daoName: (id: string) => string;
}

const plural = (count: number, one: string) => `${count} ${one}${count === 1 ? '' : 's'}`;

/** An address in a card: its label, else the short address, with "(you)" for the wallet. */
function who(address: string, ctx: CardTextContext): Segment[] {
    const you = !!ctx.wallet && ctx.wallet.toLowerCase() === address.toLowerCase();
    return [{text: ctx.nameOf(address) ?? truncateAddress(address), strong: true}, ...(you ? [{text: ' (you)'}] : [])];
}

function people(verb: string, list: string[], ctx: CardTextContext): Segment[] {
    if (list.length === 1) return [{text: `${verb} `}, ...who(list[0], ctx)];
    return [{text: `${verb} `}, {text: `${list.length} addresses`, strong: true}];
}

/**
 * The detail line of an action card, read from the built message (what is signed, not what was typed):
 * "<strong>50,000 HONEY</strong> to bze1mm…d3sk", "Add <strong>bze1…7xq4</strong> (you)".
 */
export function cardDetail(action: MsgAction, ctx: CardTextContext): Segment[] {
    switch (action.type) {
        case 'send':
            return [{text: action.amount.map(ctx.formatCoin).join(', ') || 'Nothing', strong: true}, {text: ' to '}, ...who(action.to, ctx)];
        case 'update_config':
            return action.changes.length === 0
                ? [{text: 'The same rules as today'}]
                : [{text: `${plural(action.changes.length, 'setting')} change: `}, {text: action.changes.map((c) => c.label).join(', '), strong: true}];
        case 'update_metadata':
            return [{text: 'Name: '}, {text: action.name, strong: true}, ...(action.description ? [] : [{text: ', no description'}])];
        case 'update_members': {
            const add = action.add.length > 0 ? people('Add', action.add, ctx) : [];
            const remove = action.remove.length > 0 ? people(add.length > 0 ? ', remove' : 'Remove', action.remove, ctx) : [];
            return [...add, ...remove];
        }
        case 'update_electorate': {
            const parts = [
                ...(action.srIds.length > 0 ? [plural(action.srIds.length, 'Simple reward')] : []),
                ...(action.drDenom ? ['the Compounded reward'] : []),
            ];
            return parts.length === 0 ? [{text: 'No sources'}] : [{text: 'Votes with '}, {text: parts.join(' and '), strong: true}];
        }
        case 'nominate_admin':
            return action.toVoters ? [{text: 'Hand it to its own voters'}] : [{text: 'Nominate '}, ...who(action.nominee, ctx)];
        case 'withdraw_nomination':
            return [{text: 'Cancel the pending nomination'}];
        case 'accept_admin':
            return [{text: acceptLine(ctx.nameOf(action.nominee) ?? truncateAddress(action.nominee), ctx.daoName(action.daoId))}];
        case 'admin_execute':
            return [{text: plural(action.actions.length, 'action'), strong: true}, {text: ` as ${ctx.daoName(action.daoId)}`}];
        case 'create_sub_dao':
            return [{text: action.name, strong: true}, {text: ` · ${subDaoSummary(action)}`}];
        case 'token_change_admin': case 'token_mint': case 'token_burn': case 'token_disable_minting': case 'token_set_fees': case 'token_set_branding': case 'token_set_metadata':
            return [{text: tokenTitle(action, ctx.formatCoin, (a) => ctx.nameOf(a) ?? truncateAddress(a), ctx.daoName)}];
        case 'other':
            return [{text: action.title, strong: true}];
    }
}
