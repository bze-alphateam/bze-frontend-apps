import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

const {settingsMock} = vi.hoisted(() => ({settingsMock: vi.fn()}))
vi.mock('../storage/settings', () => ({getSettings: settingsMock}))

import {GRANTER_GRANTS_MAX_PAGES, getAllGranterGrants} from './authz'

const REST = 'https://rest.example'
const respond = (status: number, body: unknown) => ({ok: status === 200, status, json: async () => body}) as Response
const generic = (grantee: string, msg: string) => ({
    granter: 'bze1dao', grantee,
    authorization: {'@type': '/cosmos.authz.v1beta1.GenericAuthorization', msg},
    expiration: null,
})

describe('getAllGranterGrants', () => {
    const fetchMock = vi.fn()

    beforeEach(() => {
        fetchMock.mockReset()
        vi.stubGlobal('fetch', fetchMock)
        settingsMock.mockReturnValue({endpoints: {restEndpoint: `${REST}/`}})
    })

    afterEach(() => vi.unstubAllGlobals())

    it('reads every page and keeps the message of a generic authorization', async () => {
        fetchMock
            .mockResolvedValueOnce(respond(200, {grants: [generic('bze1a', '/bze.tokenfactory.MsgMint')], pagination: {next_key: 'a2V5+/='}}))
            .mockResolvedValueOnce(respond(200, {
                grants: [{granter: 'bze1dao', grantee: 'bze1b', authorization: {'@type': '/cosmos.bank.v1beta1.SendAuthorization', spend_limit: []}}],
                pagination: {next_key: null},
            }))

        const grants = await getAllGranterGrants('bze1dao')

        expect(grants).toEqual([
            {granter: 'bze1dao', grantee: 'bze1a', authorizationType: '/cosmos.authz.v1beta1.GenericAuthorization', msgTypeUrl: '/bze.tokenfactory.MsgMint'},
            {granter: 'bze1dao', grantee: 'bze1b', authorizationType: '/cosmos.bank.v1beta1.SendAuthorization', msgTypeUrl: null},
        ])
        expect(fetchMock.mock.calls[0][0]).toBe(`${REST}/cosmos/authz/v1beta1/grants/granter/bze1dao?pagination.limit=100`)
        // the key goes back encoded, as the chain sent it
        expect(fetchMock.mock.calls[1][0]).toBe(`${REST}/cosmos/authz/v1beta1/grants/granter/bze1dao?pagination.limit=100&pagination.key=a2V5%2B%2F%3D`)
    })

    it('throws on an HTTP failure, so a failed read is never an empty list', async () => {
        fetchMock.mockResolvedValue(respond(500, {message: 'boom'}))
        await expect(getAllGranterGrants('bze1dao')).rejects.toThrow(/500/)
    })

    it('throws on an answer without a grant list', async () => {
        fetchMock.mockResolvedValue(respond(200, {}))
        await expect(getAllGranterGrants('bze1dao')).rejects.toThrow(/without a grant list/)
    })

    it('throws when the list is longer than the pages it reads', async () => {
        fetchMock.mockResolvedValue(respond(200, {grants: [], pagination: {next_key: 'more'}}))
        await expect(getAllGranterGrants('bze1dao')).rejects.toThrow(/more grants/)
        expect(fetchMock).toHaveBeenCalledTimes(GRANTER_GRANTS_MAX_PAGES)
    })
})
