import type { TokenElectorate } from '@bze/bze-ui-kit'

export { pickTokenElectorate, type StakingRewardLike } from '@bze/bze-ui-kit'

// A stake DAO of a factory token (BFE-388): voted by the stakers of the token's rewards. The pure
// part: the words and links around it. Which of the token's rewards can be the electorate is ui-kit's
// `pickTokenElectorate`.

export const DAO_NEW_PATH = '/dao/new'

/** `/dao/new` with the token picked; `back` is the way back to where the user came from. */
export function tokenDaoHref(denom?: string, back?: { href: string; label: string }): string {
    const q = new URLSearchParams()
    if (denom) q.set('denom', denom)
    if (back) {
        q.set('return', back.href)
        q.set('returnLabel', back.label)
    }
    const s = q.toString()
    return s ? `${DAO_NEW_PATH}?${s}` : DAO_NEW_PATH
}

/** "Voted by the stakers of: Compounded reward, Simple reward #12". */
export const votersLine = (e: Pick<TokenElectorate, 'sources'>) =>
    `Voted by the stakers of: ${e.sources.map(s => s.label).join(', ')}`

/** The rule when simple rewards were dropped for the cap. */
export const leftOutLine = (e: Pick<TokenElectorate, 'leftOut' | 'maxSr'>) =>
    e.leftOut > 0 ? `Only the ${e.maxSr} simple rewards with the most stake count.` : ''

export const nobodyStakesLine = (ticker: string) => `Nobody stakes ${ticker} yet. The DAO needs an admin until someone does.`

/** Why a token can't be picked: "No reward with a 5+ day lock". */
export const noEligibleText = (minLock: number) => `No reward with a ${minLock}+ day lock`

/** The Token step's row state (staked amount is formatted by the caller). */
export function tokenRowState(e: Pick<TokenElectorate, 'hasSources' | 'live' | 'minLock'>, stakedText: string) {
    if (!e.hasSources) return { text: noEligibleText(e.minLock), tone: 'warn' as const, disabled: true }
    if (!e.live) return { text: 'Nobody stakes it yet', tone: 'warn' as const }
    return { text: stakedText, tone: 'good' as const }
}

/** Who votes in a new DAO: the stakers of a factory token, or a fixed member list. */
export type DaoVoters = 'stakers' | 'members'

const DAO_VOTERS: readonly DaoVoters[] = ['stakers', 'members']

/**
 * Who votes, as the `/dao/new` link says: a token (`?denom=`) always means its stakers; otherwise
 * `?type=stakers` or `?type=members`. Anything else leaves the choice to the user.
 */
export function readDaoVoters(query: { get(name: string): string | null }): DaoVoters | undefined {
    if (query.get('denom')) return 'stakers'
    const type = query.get('type')
    return DAO_VOTERS.find(v => v === type)
}

/** `/dao/new` with who votes already chosen (`?type=`). */
export function daoNewHref(voters: DaoVoters): string {
    return `${DAO_NEW_PATH}?${new URLSearchParams({ type: voters }).toString()}`
}
