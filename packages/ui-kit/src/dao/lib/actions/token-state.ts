import BigNumber from 'bignumber.js';
import type {EncodeObject} from '@bze/bzejs/types';
import {readDenomBranding} from '../../../utils/branding';
import {oneCoinOf} from '../../../utils/coins';
import {msgValueToJson} from '../../../utils/signing_client_setup';
import type {AdminToken} from '../dao-tokens';
import {metadataFrom} from '../proposal-describe';
import {snakeKeys} from '../proposal-model';
import {ADMIN_EXECUTE_TYPE} from './execution';

// What a list of built messages leaves of the tokens it changes, so an action is offered, filled in and checked
// against the token as it will be when that action runs, not as it is today.

const FACTORY = '/bze.tokenfactory.';

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const text = (v: unknown): string => (typeof v === 'string' ? v : '');
/** A rate the codec left out is its default, zero. */
const rate = (v: unknown): BigNumber => new BigNumber(text(v) || 0);

/** What one tokenfactory message makes of the token it names; the token itself for a message that changes none of this. */
function changed(token: AdminToken, type: string, msg: Record<string, unknown>): AdminToken {
    switch (type) {
        case `${FACTORY}MsgMint`:
        case `${FACTORY}MsgBurn`: {
            const amount = oneCoinOf(msg.coins)?.amount;
            if (token.supply === null || !amount) return token;
            return {...token, supply: new BigNumber(token.supply).plus(type === `${FACTORY}MsgMint` ? amount : `-${amount}`).toFixed(0)};
        }
        case `${FACTORY}MsgDisableMinting`:
            return {...token, mintable: false};
        case `${FACTORY}MsgChangeAdmin`: {
            const admin = text(msg.new_admin).toLowerCase();
            // giving the admin up also turns minting off
            return {...token, admin, mintable: token.mintable && admin !== ''};
        }
        case `${FACTORY}MsgSetDenomConfig`:
            return {...token, fees: {communityPool: text(msg.community_pool), transferFee: rate(msg.transfer_fee), gasSurcharge: rate(msg.gas_surcharge)}};
        case `${FACTORY}MsgSetDenomMetadata`:
            return {...token, metadata: metadataFrom(isObject(msg.metadata) ? snakeKeys(msg.metadata) : {})};
        case `${FACTORY}MsgSetDenomBranding`: {
            // no kit in the message removes it; one that cannot be read leaves a kit nobody knows
            if (msg.branding === undefined || msg.branding === null) return {...token, brandKit: {kit: null}};
            const kit = readDenomBranding(msg.branding);
            return {...token, brandKit: kit && {kit}};
        }
        default:
            return token;
    }
}

/** The token a message is about; a mint or burn names it in its coin, the metadata in its base. */
function denomOf(type: string, msg: Record<string, unknown>): unknown {
    if (type === `${FACTORY}MsgMint` || type === `${FACTORY}MsgBurn`) return oneCoinOf(msg.coins)?.denom;
    if (type === `${FACTORY}MsgSetDenomMetadata`) return isObject(msg.metadata) ? msg.metadata.base : undefined;
    return msg.denom;
}

/** One message read back from its bytes, the ones an admin execute packs included. Only the token's admin can change it. */
function run(tokens: readonly AdminToken[], json: Record<string, unknown>): readonly AdminToken[] {
    const type = text(json['@type']);
    const msg = snakeKeys(json);
    if (type === ADMIN_EXECUTE_TYPE) return (Array.isArray(msg.msgs) ? msg.msgs.filter(isObject) : []).reduce(run, tokens);
    const denom = denomOf(type, msg);
    return tokens.map((t) => (t.denom === denom && t.admin !== '' && t.admin === text(msg.creator).toLowerCase() ? changed(t, type, msg) : t));
}

/** The tokens after `msgs` ran, in order; the same list when none of them can change a token. */
export function tokensAfter(msgs: readonly EncodeObject[], tokens: readonly AdminToken[]): readonly AdminToken[] {
    return msgs.reduce<readonly AdminToken[]>((now, {typeUrl, value}) => {
        if (!typeUrl.startsWith(FACTORY) && typeUrl !== ADMIN_EXECUTE_TYPE) return now;
        try {
            return run(now, {'@type': typeUrl, ...msgValueToJson(typeUrl, value)});
        } catch {
            // a message that cannot be read back is refused where the list is checked
            return now;
        }
    }, tokens);
}
