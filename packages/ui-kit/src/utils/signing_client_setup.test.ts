import { describe, expect, it } from 'vitest'
import '@bze/bzejs'
import { encodeMsgValue, hasMsgCodec, msgValueFromJson, msgValueToJson, registeredMsgTypeUrls } from './signing_client_setup'
import { packDaoMsgs } from './dao/msgs'
import { MsgTightenRateLimit } from '@bze/bzejs/bze/guardian/v1/tx'

const SEND = '/cosmos.bank.v1beta1.MsgSend'

describe('message value from and to JSON', () => {
    it('knows the registered types only', () => {
        expect(hasMsgCodec(SEND)).toBe(true)
        expect(hasMsgCodec('/cosmos.bank.v1beta1.MsgUnknown')).toBe(false)
    })

    it('reads snake_case JSON through the codec and writes back what the bytes carry', () => {
        const value = msgValueFromJson(SEND, {from_address: 'bze1a', to_address: 'bze1b', amount: [{denom: 'ubze', amount: '5'}]})
        expect(msgValueToJson(SEND, value)).toEqual({from_address: 'bze1a', to_address: 'bze1b', amount: [{denom: 'ubze', amount: '5'}]})
        expect(encodeMsgValue(SEND, value).length).toBeGreaterThan(0)
    })

    it('leaves out fields the codec does not know', () => {
        const value = msgValueFromJson(SEND, {from_address: 'bze1a', to_address: 'bze1b', amount: [], bogus: 'x'})
        expect(msgValueToJson(SEND, value)).not.toHaveProperty('bogus')
    })

    it('leaves defaults out altogether, not as undefined properties', () => {
        const typeUrl = '/bze.dao.MsgUpdateMembers'
        const json = msgValueToJson(typeUrl, msgValueFromJson(typeUrl, {authority: 'bze1a', dao_id: '4', add: ['bze1b']}))
        expect(Object.values(json).every((v) => v !== undefined)).toBe(true)
        expect(json).toMatchObject({authority: 'bze1a', dao_id: '4', add: ['bze1b']})
    })

    it('reads the messages packed inside an admin execute through their own codecs, each with its @type', () => {
        const typeUrl = '/bze.dao.MsgAdminExecute'
        const send = {typeUrl: SEND, value: msgValueFromJson(SEND, {from_address: 'bze1a', to_address: 'bze1b', amount: [{denom: 'ubze', amount: '5'}]})}
        const members = {typeUrl: '/bze.dao.MsgUpdateMembers', value: msgValueFromJson('/bze.dao.MsgUpdateMembers', {authority: 'bze1a', dao_id: '4', add: ['bze1b']})}
        const value = msgValueFromJson(typeUrl, {admin: 'bze1c', dao_id: '7', msgs: []})
        const packed = {...(value as object), msgs: packDaoMsgs([send, members])}
        expect(msgValueToJson(typeUrl, packed)).toEqual({
            admin: 'bze1c',
            dao_id: '7',
            msgs: [
                {'@type': SEND, from_address: 'bze1a', to_address: 'bze1b', amount: [{denom: 'ubze', amount: '5'}]},
                {'@type': '/bze.dao.MsgUpdateMembers', authority: 'bze1a', dao_id: '4', add: ['bze1b'], remove: []},
            ],
        })
    })

    it('throws for a packed message of a type without a codec: what is signed must be readable', () => {
        const typeUrl = '/bze.dao.MsgAdminExecute'
        const value = msgValueFromJson(typeUrl, {admin: 'bze1c', dao_id: '7', msgs: []})
        const unknown = {typeUrl: '/nope.MsgUnknown', value: new Uint8Array([1, 2])}
        expect(() => msgValueToJson(typeUrl, {...(value as object), msgs: [unknown]})).toThrow(/no encoder|no decoder/)
    })

    it('throws for a type without a codec', () => {
        expect(() => msgValueFromJson('/nope.Msg', {})).toThrow(/no decoder/)
        expect(() => msgValueToJson('/nope.Msg', {})).toThrow(/no decoder/)
    })
})

describe('x/guardian messages', () => {
    const SIGNER = 'bze1guardian'
    // One value per guardian type URL: a missing registration fails here, not in the wallet.
    const CASES: [string, Record<string, unknown>][] = [
        ['/bze.guardian.v1.MsgCloseChannel', {signer: SIGNER, channel_id: 'channel-3'}],
        ['/bze.guardian.v1.MsgBlockDenom', {signer: SIGNER, denom: 'ibc/ABC'}],
        ['/bze.guardian.v1.MsgTightenRateLimit', {signer: SIGNER, denom: 'ubze', channel_id: 'channel-0', max_percent_send: '0', max_percent_recv: '5'}],
        ['/bze.guardian.v1.MsgHaltTradingDenoms', {signer: SIGNER, denoms: ['factory/bze1a/utoken', 'uother']}],
        ['/bze.guardian.v1.MsgPauseAutomation', {signer: SIGNER}],
        ['/bze.guardian.v1.MsgDisableMessages', {signer: SIGNER, msg_type_urls: ['/bze.tradebin.MsgMultiSwap']}],
        ['/bze.guardian.v1.MsgHaltChain', {signer: SIGNER, reason: 'incident'}],
        ['/bze.guardian.v1.MsgUnblockDenom', {authority: SIGNER, denom: 'ibc/ABC'}],
        ['/bze.guardian.v1.MsgReopenChannel', {authority: SIGNER, channel_id: 'channel-3'}],
        ['/bze.guardian.v1.MsgResumeAutomation', {authority: SIGNER}],
        ['/bze.guardian.v1.MsgUpdateParams', {authority: SIGNER, params: {guardian: 'bze1new'}}],
    ]

    it.each(CASES)('encodes and decodes %s', (typeUrl, body) => {
        expect(hasMsgCodec(typeUrl)).toBe(true)
        expect(registeredMsgTypeUrls()).toContain(typeUrl)
        const value = msgValueFromJson(typeUrl, body)
        expect(encodeMsgValue(typeUrl, value).length).toBeGreaterThan(0)
        expect(msgValueToJson(typeUrl, value)).toEqual(body)
    })

    // Amino drops zero values on this chain; the protobuf bytes must carry the 0 % quota, or the
    // chain reads an unset Int and refuses the message.
    it('keeps a 0 % rate-limit quota in the encoded bytes', () => {
        const typeUrl = '/bze.guardian.v1.MsgTightenRateLimit'
        const value = {signer: SIGNER, denom: 'ubze', channelId: 'channel-0', maxPercentSend: '0', maxPercentRecv: '0'}
        const decoded = MsgTightenRateLimit.decode(encodeMsgValue(typeUrl, value))
        expect(decoded.maxPercentSend).toBe('0')
        expect(decoded.maxPercentRecv).toBe('0')
        // the control: an empty quota is left out of the bytes altogether
        expect(MsgTightenRateLimit.decode(encodeMsgValue(typeUrl, {...value, maxPercentSend: ''})).maxPercentSend).toBe('')
    })
})
