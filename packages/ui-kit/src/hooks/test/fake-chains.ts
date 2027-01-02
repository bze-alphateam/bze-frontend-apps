/**
 * Chain wallets for the bridge tests. Each chain has the address the wallet library restored from
 * localStorage (`cached`) and the address the extension reports now (`live`). A wallet behaves as
 * the library's does: refreshAccount() moves the live address into the cache and never throws, a
 * failed read marks the chain disconnected and clears the cache, and getAccount() answers from the
 * cache or asks the extension again. The wallet object of a chain is the same on every render.
 */
export interface FakeChain {
    cached?: string
    live?: string
    refreshFails?: boolean
    /** The extension answers only once this settles. */
    answers?: Promise<void>
    disconnected?: boolean
}

export const chains: Record<string, FakeChain> = {}

const state = (name: string) => (chains[name]?.disconnected ? 'Disconnected' : 'Connected')

const makeWallet = (name: string) => ({
    get walletState() {
        return state(name)
    },
    connect: async () => {},
    refreshAccount: async () => {
        const chain = chains[name]
        await chain.answers
        if (chain.refreshFails) {
            chain.disconnected = true
            chain.cached = undefined
            return
        }
        chain.cached = chain.live
    },
    getAccount: async () => {
        const chain = chains[name]
        if (!chain.cached) chain.cached = chain.live
        return chain.cached ? { address: chain.cached } : undefined
    },
})

const wallets: Record<string, ReturnType<typeof makeWallet>> = {}

/** Stands in for interchain-kit's useChain(). */
export const useFakeChain = (name: string) => ({
    status: state(name),
    address: chains[name]?.cached,
    connect: () => {},
    wallet: (wallets[name] ??= makeWallet(name)),
})
