// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'

const { executeIbcTransfer, toastMock } = vi.hoisted(() => ({
    executeIbcTransfer: vi.fn(),
    toastMock: { error: vi.fn(), warning: vi.fn() },
}))

vi.mock('@interchain-kit/react', async () => ({ useChain: (await import('./test/fake-chains')).useFakeChain }))
vi.mock('./useIbcBridgeTransfer', () => ({
    useIbcBridgeTransfer: () => ({ executeIbcTransfer, isExecuting: false, progressMessage: '' }),
}))
vi.mock('./useToast', () => ({ useToast: () => ({ toast: toastMock }) }))
vi.mock('../constants/chain', async (importOriginal) => ({
    ...(await importOriginal<typeof import('../constants/chain')>()),
    getChainName: () => 'beezee',
}))

import { chains } from './test/fake-chains'
import { useBridgeTransfer } from './useBridgeTransfer'

type Input = Parameters<typeof useBridgeTransfer>[0]

const WITHDRAW = {
    direction: 'withdraw',
    asset: { balance: { denom: 'ibc/PHOTON', decimals: 6 } },
    destination: { chainName: 'atomone', displayName: 'AtomOne', bzeSideChannelId: 'channel-6' },
    amount: '500',
    routePreview: undefined,
} as unknown as Input

const DEPOSIT = {
    direction: 'deposit',
    asset: {
        counterparty: { chainName: 'atomone', displayName: 'AtomOne' },
        ibcData: { counterparty: { channelId: 'channel-1' } },
        sourceDenom: 'uphoton',
        bzeAsset: { decimals: 6 },
    },
    amount: '500',
    routePreview: undefined,
} as unknown as Input

/** Renders the hook, waits until the addresses are displayed, then sends. */
const run = async (input: Input, beforeSend?: () => void) => {
    const { result } = renderHook(() => useBridgeTransfer(input))
    await waitFor(() => expect(result.current.destAddress).toBeDefined())
    if (input.direction === 'deposit') await waitFor(() => expect(result.current.sourceAddress).toBeDefined())
    beforeSend?.()
    let ok = false
    await act(async () => { ok = await result.current.executeTransfer() })
    return { ok, result }
}

beforeEach(() => {
    vi.clearAllMocks()
    executeIbcTransfer.mockResolvedValue(true)
    chains.beezee = { cached: 'bze1current', live: 'bze1current' }
    chains.atomone = { cached: 'atone1current', live: 'atone1current' }
})

describe('useBridgeTransfer', () => {
    it('withdraws to the address the wallet reports now, not the restored one', async () => {
        chains.atomone = { cached: 'atone1previous', live: 'atone1current' }

        expect((await run(WITHDRAW)).ok).toBe(true)

        expect(executeIbcTransfer).toHaveBeenCalledWith({
            isDeposit: false,
            sourceChannel: 'channel-6',
            tokenDenom: 'ibc/PHOTON',
            decimals: 6,
            sourceAddress: 'bze1current',
            destAddress: 'atone1current',
            amount: '500',
        })
    })

    it('deposits to the BeeZee address the wallet reports now', async () => {
        chains.beezee = { cached: 'bze1previous', live: 'bze1current' }

        expect((await run(DEPOSIT)).ok).toBe(true)

        expect(executeIbcTransfer).toHaveBeenCalledWith({
            isDeposit: true,
            sourceChannel: 'channel-1',
            tokenDenom: 'uphoton',
            decimals: 6,
            sourceAddress: 'atone1current',
            destAddress: 'bze1current',
            amount: '500',
        })
    })

    it('sends nothing when reading the destination address fails, even if a second read would answer', async () => {
        const { ok } = await run(WITHDRAW, () => { chains.atomone.refreshFails = true })

        expect(ok).toBe(false)

        expect(executeIbcTransfer).not.toHaveBeenCalled()
        expect(toastMock.error).toHaveBeenCalledWith('Transfer failed', expect.stringContaining('reconnect'))
    })

    it.each([
        ['before any address was displayed', false],
        ['after the address was displayed', true],
    ])('sends nothing when the wallet does not answer, %s', async (_, displayed) => {
        const never = new Promise<void>(() => {})
        if (!displayed) chains.atomone = { cached: 'atone1previous', live: 'atone1current', answers: never }
        const { result } = renderHook(() => useBridgeTransfer(WITHDRAW))
        if (displayed) await waitFor(() => expect(result.current.destAddress).toBe('atone1current'))
        chains.atomone.answers = never

        vi.useFakeTimers()
        try {
            let ok: boolean | undefined
            await act(async () => {
                const pending = result.current.executeTransfer().then((r) => { ok = r })
                await vi.advanceTimersByTimeAsync(2_000)
                await pending
            })

            expect(ok).toBe(false)
            expect(executeIbcTransfer).not.toHaveBeenCalled()
            if (displayed) expect(toastMock.error).toHaveBeenCalledWith('Transfer failed', expect.stringContaining('reconnect'))
            else expect(toastMock.warning).toHaveBeenCalledWith('Waiting for your wallet', expect.stringContaining('nothing was sent'))
        } finally {
            vi.useRealTimers()
        }
    })

    it('asks for a wallet connection when the destination chain is not connected', async () => {
        chains.atomone = { disconnected: true }
        const { result } = renderHook(() => useBridgeTransfer(WITHDRAW))

        let ok: boolean | undefined
        await act(async () => { ok = await result.current.executeTransfer() })

        expect(ok).toBe(false)
        expect(result.current.destAddress).toBeUndefined()
        expect(executeIbcTransfer).not.toHaveBeenCalled()
        expect(toastMock.error).toHaveBeenCalledWith('Transfer failed', expect.stringContaining('AtomOne'))
    })

    it('sends nothing when the destination address changed since it was displayed, then sends on a second confirmation', async () => {
        const { ok, result } = await run(WITHDRAW, () => { chains.atomone.live = 'atone1other' })

        expect(ok).toBe(false)
        expect(executeIbcTransfer).not.toHaveBeenCalled()
        expect(toastMock.warning).toHaveBeenCalledTimes(1)
        await waitFor(() => expect(result.current.destAddress).toBe('atone1other'))

        await act(async () => { await result.current.executeTransfer() })
        expect(executeIbcTransfer).toHaveBeenCalledWith(expect.objectContaining({ destAddress: 'atone1other' }))
    })

    it('sends nothing when either end of a deposit changed since it was displayed', async () => {
        expect((await run(DEPOSIT, () => { chains.atomone.live = 'atone1other' })).ok).toBe(false)
        expect((await run(DEPOSIT, () => { chains.beezee.live = 'bze1other' })).ok).toBe(false)

        expect(executeIbcTransfer).not.toHaveBeenCalled()
        expect(toastMock.warning).toHaveBeenCalledTimes(2)
    })

    it('reads the address again when the destination changes', async () => {
        chains.osmosis = { cached: 'osmo1previous', live: 'osmo1current' }
        const toOsmosis = { ...WITHDRAW, destination: { chainName: 'osmosis', displayName: 'Osmosis', bzeSideChannelId: 'channel-0' } } as unknown as Input
        const { result, rerender } = renderHook((input: Input) => useBridgeTransfer(input), { initialProps: WITHDRAW })
        await waitFor(() => expect(result.current.destAddress).toBe('atone1current'))

        rerender(toOsmosis)

        expect(result.current.destAddress).toBeUndefined()
        await waitFor(() => expect(result.current.destAddress).toBe('osmo1current'))
    })
})
