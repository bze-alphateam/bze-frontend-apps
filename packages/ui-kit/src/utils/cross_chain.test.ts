import { describe, expect, it, vi } from 'vitest'

vi.mock('../constants/chain', async (importOriginal) => {
    const original = await importOriginal<typeof import('../constants/chain')>()
    return {
        ...original,
        // A chain whose registry entry lists no fee tokens.
        getChainByName: (name: string) => (name === 'nofees' ? { chainName: 'nofees', fees: { feeTokens: [] } } : original.getChainByName(name)),
    }
})

import { isPossibleFeeDenom } from './cross_chain'

describe('isPossibleFeeDenom', () => {
    it('is true for a fee token the chain registry lists', () => {
        expect(isPossibleFeeDenom('cosmoshub', 'uatom')).toBe(true)
        expect(isPossibleFeeDenom('osmosis', 'uosmo')).toBe(true)
    })

    it('matches the chain name case-insensitively', () => {
        expect(isPossibleFeeDenom('CosmosHub', 'uatom')).toBe(true)
    })

    it('is false for a coin the chain does not take as fee', () => {
        expect(isPossibleFeeDenom('cosmoshub', 'ibc/0000000000000000000000000000000000000000000000000000000000000000')).toBe(false)
        expect(isPossibleFeeDenom('osmosis', 'uatom')).toBe(false)
    })

    it('is true when the chain is not in the registry', () => {
        expect(isPossibleFeeDenom('not-a-chain', 'uatom')).toBe(true)
    })

    it('is true when the chain lists no fee tokens', () => {
        expect(isPossibleFeeDenom('nofees', 'uatom')).toBe(true)
    })
})
