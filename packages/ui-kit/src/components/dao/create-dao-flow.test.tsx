// @vitest-environment jsdom
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'
import {cleanup, fireEvent, render, screen, waitFor, within} from '@testing-library/react'
import {ChakraProvider, defaultSystem} from '@chakra-ui/react'
import BigNumber from 'bignumber.js'
import {toBech32} from '@interchainjs/encoding'
import {RECORDED_PARAMS} from '../../query/dao.fixtures'
import type {DaoStakeSource} from '../../utils/dao/create-sources'
import type {CreateDaoTx} from '../../hooks/useCreateDao'
import {CreateDaoFlow, type CreateDaoFlowProps, type SubDaoMode} from './create-dao-flow'

const addr = (n: number) => toBech32('bze', new Uint8Array(20).fill(n))
const CREATOR = addr(1)

// The wallet, assets and fee hooks are fed directly; the chain reads go through `services`.
const {txMock, chain} = vi.hoisted(() => ({txMock: {current: undefined as unknown as CreateDaoTx}, chain: {address: undefined as string | undefined}}))

vi.mock('@interchain-kit/react', () => ({useChain: () => ({address: chain.address ?? CREATOR})}))
vi.mock('../../hooks/useAssets', () => ({
    useAssets: () => ({denomTicker: (d: string) => (d === 'ubze' ? 'BZE' : d.split('/').pop()!.toUpperCase()), denomDecimals: () => 6}),
}))
vi.mock('../../hooks/useBalances', () => ({useBalance: (denom: string) => ({balance: {denom, amount: new BigNumber('900000000000')}})}))
vi.mock('../../hooks/useTx', () => ({useBZETx: () => ({tx: (...a: Parameters<CreateDaoTx>) => txMock.current(...a)})}))
vi.mock('../../hooks/useFeeEstimate', () => ({
    useFeeEstimate: () => ({method: 'native', isLoading: false, resolvedFee: {denom: 'ubze', amount: '50000000000'}}),
}))
vi.mock('../../hooks/useGasFeeEstimate', () => ({useGasFeeEstimate: () => ({estimate: undefined})}))
vi.mock('../../hooks/useTxFeeDenom', () => ({useTxFeeDenom: () => ({denom: 'ubze'})}))
vi.mock('../fee-estimate', () => ({FeeEstimateRow: () => null}))

const HONEY = 'factory/bze1x/honey'
const SOURCES: DaoStakeSource[] = [
    {kind: 'sr', id: '1', stakingDenom: HONEY, lock: 14, staked: '5000000'},
    {kind: 'sr', id: '3', stakingDenom: 'ubze', lock: 21, staked: '9000000'},
]

const services = (over: Partial<NonNullable<CreateDaoFlowProps['services']>> = {}) => ({
    getParams: async () => RECORDED_PARAMS.params,
    getSources: async () => SOURCES,
    getDaoByAddress: async () => null,
    fetchTxEvents: vi.fn().mockRejectedValue(new Error('x')),
    getTxLanding: vi.fn().mockResolvedValue('notfound'),
    ...over,
})

const renderFlow = (props: Partial<CreateDaoFlowProps> = {}) =>
    render(
        <ChakraProvider value={defaultSystem}>
            <CreateDaoFlow onCreated={vi.fn()} services={services()} {...props}/>
        </ChakraProvider>,
    )

const next = (name = 'Continue') => fireEvent.click(screen.getByRole('button', {name: new RegExp(name)}))
const current = () => document.querySelector('[data-state="current"]')!.getAttribute('data-testid')

const {scrollTo, scrollIntoView} = Element.prototype
afterEach(() => {
    vi.unstubAllGlobals()
    Element.prototype.scrollTo = scrollTo
    Element.prototype.scrollIntoView = scrollIntoView
})

beforeEach(() => {
    cleanup()
    txMock.current = vi.fn(async () => true)
    chain.address = undefined
    // jsdom lacks what Chakra's Select (zag, the rules step's selects) touches
    Element.prototype.scrollTo = vi.fn()
    Element.prototype.scrollIntoView = vi.fn()
    vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
})

describe('CreateDaoFlow with a locked type and staking token', () => {
    const preset = {type: 'DAO_TYPE_STAKE' as const, name: 'HONEY Holders', electorate: {sr_ids: ['1'], dr_denom: ''}}

    it('skips the Type step, shows who set it, and lists only the rewards of that token', async () => {
        renderFlow({preset, locked: {type: true, stakingDenom: HONEY}, lockedBy: 'the Factory'})

        await screen.findByTestId('create-dao-flow')
        expect(current()).toBe('step-name')
        const type = screen.getByTestId('step-type')
        expect(type.getAttribute('data-state')).toBe('done')
        expect(type.textContent).toContain('Set by the Factory')
        expect(within(type).queryByRole('button', {name: /Edit/})).toBeNull()
        expect((screen.getByPlaceholderText('Hive Council') as HTMLInputElement).value).toBe('HONEY Holders')

        next()
        await screen.findByTestId('source-picker')
        expect(screen.getByTestId('source-sr-1')).toBeTruthy()
        expect(screen.queryByTestId('source-sr-3')).toBeNull() // the BZE reward is not offered
        expect(screen.getByTestId('source-sr-1').querySelector('input')!.checked).toBe(true)
    })

    it('the preset deposit is in the signed rules from the start (the token is known)', async () => {
        renderFlow({preset, locked: {type: true, stakingDenom: HONEY}})
        await screen.findByTestId('create-dao-flow')
        next(); await screen.findByTestId('source-picker')
        next(); next() // voters, admin: an external admin keeps it valid either way
        // admin: nobody decides is valid here (HONEY is staked), so the next step is rules
        await waitFor(() => expect(current()).toBe('step-rules'))
        expect(screen.getByTestId('preset-token-community').getAttribute('data-checked')).toBe('')
        next('Continue to review')
        expect((await screen.findByTestId('review-proposal deposit')).textContent).toContain('1,000 HONEY')
    })

    it('the rules step: a field error says how many fields to fix, an edit keeps the preset, the coins pin BZE then the staked token', async () => {
        renderFlow({preset, locked: {type: true, stakingDenom: HONEY}})
        await screen.findByTestId('create-dao-flow')
        next(); await screen.findByTestId('source-picker')
        next(); next()
        await waitFor(() => expect(current()).toBe('step-rules'))

        fireEvent.change(screen.getByTestId('rules-expediteQuorumPct-input'), {target: {value: '10'}})
        expect(screen.getByTestId('step-error').textContent).toBe('Fix 1 field to continue.')
        expect(screen.getByTestId('rules-expediteQuorumPct').textContent).toContain('At least the turnout for a normal vote (33.4 %).')
        fireEvent.change(screen.getByTestId('rules-expediteQuorumPct-input'), {target: {value: '70'}})
        expect(screen.queryByTestId('step-error')).toBeNull()
        expect(screen.getByTestId('preset-token-community').getAttribute('data-checked')).toBe('')
        expect(screen.getByTestId('rules-edited').textContent).toContain('Edited from Token community · 1 field')

        fireEvent.click(screen.getByTestId('rules-cost-coin'))
        const coins = within(screen.getByTestId('rules-cost-coin-list')).getAllByRole('option')
        expect(coins.map(o => o.querySelector('strong')?.textContent)).toEqual(['BZE', 'HONEY'])
        expect(coins[1].textContent).toContain('Your voters stake it')
    })
})

const toReview = async (props: Partial<CreateDaoFlowProps> = {}) => {
    renderFlow({preset: {name: 'Hive Council', members: [CREATOR, addr(2)]}, ...props})
    await screen.findByTestId('create-dao-flow')
    next() // type
    next() // name
    next() // voters
    next() // admin
    next('Continue to review')
    await screen.findByTestId('review')
}

describe('the review', () => {
    it('shows the proposal cost and deposit that will be signed and the free-proposals warning', async () => {
        await toReview()
        expect(screen.getByTestId('review-proposal cost').textContent).toContain('None')
        expect(screen.getByTestId('review-proposal deposit').textContent).toContain('None')
        expect(screen.getByText(/Proposals are free here/)).toBeTruthy()
    })
})

describe('creating', () => {
    it('clears the draft and does not call onCreated when the DAO exists but its id could not be read', async () => {
        const onCreated = vi.fn(), onDraftChange = vi.fn()
        txMock.current = async (_m, o) => { o?.onSuccess?.({txhash: 'ABC', height: 1, code: 0}); return true }
        await toReview({onCreated, onDraftChange})

        fireEvent.click(screen.getByRole('button', {name: /Create DAO/}))
        await screen.findByText('The DAO was created')
        expect(onDraftChange).toHaveBeenLastCalledWith(undefined)
        expect(onCreated).not.toHaveBeenCalled()
    })

    it('after a timeout the button stays off, the hash can be checked and a refused tx frees the retry', async () => {
        const tx = vi.fn<CreateDaoTx>(async (_m, o) => { o?.onBroadcast?.('HASH1'); o?.onFailure?.('took too long', {stage: 'timeout'}); return false })
        txMock.current = tx
        const getTxLanding = vi.fn().mockResolvedValue('failed')
        await toReview({services: services({getTxLanding})})

        fireEvent.click(screen.getByRole('button', {name: /Create DAO/}))
        await screen.findByText('Waiting for the chain')
        expect((screen.getByRole('button', {name: /Create DAO/}) as HTMLButtonElement).disabled).toBe(true)
        fireEvent.click(screen.getByRole('button', {name: /Create DAO/}))
        expect(tx).toHaveBeenCalledTimes(1)

        fireEvent.click(screen.getByTestId('check-tx'))
        await screen.findByText(/refused by the chain/)
        expect(getTxLanding).toHaveBeenCalledWith('HASH1')
    })

    it('hands a created DAO to onCreated', async () => {
        const onCreated = vi.fn()
        const events = [{type: 'bze.dao.EventDaoCreated', attributes: [{key: 'id', value: '"9"'}, {key: 'address', value: '"bze1d"'}]}]
        txMock.current = async (_m, o) => { o?.onSuccess?.({txhash: 'ABC', height: 1, code: 0, events}); return true }
        await toReview({onCreated})
        fireEvent.click(screen.getByRole('button', {name: /Create DAO/}))
        await waitFor(() => expect(onCreated).toHaveBeenCalledWith({id: '9', address: 'bze1d', txHash: 'ABC'}))
    })
})

describe('the SubDAO mode', () => {
    const PARENT = addr(7)
    const MEMBER = addr(3)
    const subDao = (over: Partial<SubDaoMode> = {}): SubDaoMode => ({
        parent: {name: 'Hive Council', address: PARENT},
        treasury: [{denom: 'ubze', amount: '250000000000'}],
        onAdd: vi.fn(),
        ...over,
    })
    const renderSub = (mode: SubDaoMode, props: Partial<CreateDaoFlowProps> = {}, svc = services()) =>
        render(
            <ChakraProvider value={defaultSystem}>
                <CreateDaoFlow subDao={mode} services={svc} {...(props as object)}/>
            </ChakraProvider>,
        )
    const fillName = (name = 'Bounty Board') => fireEvent.change(screen.getByPlaceholderText('Hive Council'), {target: {value: name}})
    /** Type (Stakers) → Name → Voters (None yet) → Rules → Review. */
    const stakersToReview = async () => {
        await screen.findByTestId('create-dao-flow')
        fireEvent.click(screen.getByTestId('type-stake').querySelector('input')!)
        next(); fillName(); next()
        expect(current()).toBe('step-voters')
        next()
        next('Continue to review')
        await screen.findByTestId('review')
    }

    it('needs no wallet: the parent DAO is the creator, with a fixed "Run by" line and five steps, no Admin step', async () => {
        chain.address = ''
        renderSub(subDao())
        await screen.findByTestId('create-dao-flow')
        expect(screen.queryByText('Connect your wallet')).toBeNull()
        expect(screen.getByTestId('subdao-run-by').textContent).toContain('Run by Hive Council')
        fireEvent.click(within(screen.getByTestId('subdao-run-by')).getByRole('button', {name: 'About Run by'}))
        expect(screen.getByTestId('subdao-run-by').textContent).toContain("Hive Council's proposals act for it, without its own vote.")
        expect(screen.getByText(/Step 1 of 5 · Type/)).toBeTruthy()
        expect(screen.queryByTestId('step-admin')).toBeNull()
    })

    it('a Stakers SubDAO starts with "None yet": no rewards are read, no deposit, and the message comes back unsigned', async () => {
        const getSources = vi.fn(async () => SOURCES)
        const mode = subDao()
        renderSub(mode, {}, services({getSources}))
        await screen.findByTestId('create-dao-flow')
        fireEvent.click(screen.getByTestId('type-stake').querySelector('input')!)
        next(); fillName(); next()
        expect(screen.getByTestId('voters-later').textContent).toContain('None yet, Hive Council runs it')
        expect(screen.getByTestId('voters-later').textContent).toContain('Default')
        expect(screen.getByTestId('voters-later').querySelector('input')!.checked).toBe(true)
        expect(screen.queryByTestId('source-picker')).toBeNull()
        next()
        next('Continue to review')
        await screen.findByTestId('review')
        expect(getSources).not.toHaveBeenCalled()
        expect(screen.getByTestId('review-voters').textContent).toBe('None yet, Hive Council runs it')
        expect(screen.getByTestId('review-run by').textContent).toBe('Hive Council')
        expect(screen.getByTestId('review-rules').textContent).toContain('Token community')
        expect(screen.getByTestId('review-proposal deposit').textContent).toContain('None')
        expect(screen.getByTestId('fee-amount').textContent).toBe("Paid from Hive Council's treasury: 50,000 BZE, burned")
        expect(screen.getByTestId('fee-balance').textContent).toContain('Treasury holds 250,000 BZE ✓ enough')
        expect(txMock.current).not.toHaveBeenCalled()

        fireEvent.click(screen.getByRole('button', {name: /Add to proposal/}))
        const added = (mode.onAdd as ReturnType<typeof vi.fn>).mock.calls[0][0]
        expect(added.msg.typeUrl).toBe('/bze.dao.MsgCreateDao')
        expect(added.args).toMatchObject({creator: PARENT, admin: PARENT, type: 'DAO_TYPE_STAKE', name: 'Bounty Board', members: [], electorate: {sr_ids: [], dr_denom: ''}})
        expect(added.args.config.proposal_deposit).toBeNull()
        expect(added.draft.votersLater).toBe(true)
        expect(txMock.current).not.toHaveBeenCalled()
    })

    it('drops the deposit the rewards gave once the voters go back to "None yet"', async () => {
        const mode = subDao()
        renderSub(mode)
        await screen.findByTestId('create-dao-flow')
        fireEvent.click(screen.getByTestId('type-stake').querySelector('input')!)
        next(); fillName(); next()
        fireEvent.click(screen.getByTestId('voters-now').querySelector('input')!)
        await screen.findByTestId('source-picker')
        fireEvent.click(screen.getByTestId('source-sr-1').querySelector('input')!)
        next()
        await waitFor(() => expect(current()).toBe('step-rules'))
        next('Continue to review')
        expect((await screen.findByTestId('review-proposal deposit')).textContent).toContain('1,000 HONEY')

        fireEvent.click(screen.getByRole('button', {name: 'Edit Voters'}))
        fireEvent.click(screen.getByTestId('voters-later').querySelector('input')!)
        next()
        next('Continue to review')
        expect((await screen.findByTestId('review-proposal deposit')).textContent).toContain('None')
        fireEvent.click(screen.getByRole('button', {name: /Add to proposal/}))
        expect((mode.onAdd as ReturnType<typeof vi.fn>).mock.calls[0][0].args.electorate).toEqual({sr_ids: [], dr_denom: ''})
    })

    it('"Pick staking rewards now" needs at least one reward', async () => {
        renderSub(subDao())
        await screen.findByTestId('create-dao-flow')
        fireEvent.click(screen.getByTestId('type-stake').querySelector('input')!)
        next(); fillName(); next()
        fireEvent.click(screen.getByTestId('voters-now').querySelector('input')!)
        await screen.findByTestId('source-picker')
        expect(screen.getByTestId('step-error').textContent).toBe('Pick at least one staking reward, or choose "None yet".')
    })

    it('a member list starts empty (the parent is not a member) and needs at least one member', async () => {
        renderSub(subDao())
        await screen.findByTestId('create-dao-flow')
        next(); fillName(); next()
        expect(current()).toBe('step-voters')
        expect((screen.getByLabelText('Members') as HTMLTextAreaElement).value).toBe('')
        expect(screen.queryByTestId('voters-later')).toBeNull()
        expect(screen.getByTestId('step-error').textContent).toBe('Add at least one member.')
        expect(screen.getByRole('button', {name: 'About Members'})).toBeTruthy()
        fireEvent.change(screen.getByLabelText('Members'), {target: {value: MEMBER}})
        expect(screen.queryByTestId('step-error')).toBeNull()
    })

    it('warns when the treasury is short but still adds, counting the rest of the proposal', async () => {
        const mode = subDao({treasury: [{denom: 'ubze', amount: '250000000000'}], otherSpend: [{denom: 'ubze', amount: '210000000000'}]})
        renderSub(mode)
        await stakersToReview()
        expect(screen.getByTestId('treasury-short').textContent).toBe('Not enough today: with the fee this proposal spends 260,000 BZE, the treasury holds 250,000 BZE. If it is still short when it passes, the actions fail and anyone can retry until the deadline.')
        fireEvent.click(screen.getByRole('button', {name: /Add to proposal/}))
        expect(mode.onAdd).toHaveBeenCalledTimes(1)
    })

    it('does not show the Factory free-proposals warning in SubDAO mode', async () => {
        renderSub(subDao())
        await stakersToReview()
        expect(screen.queryByText(/Proposals are free here/)).toBeNull()
        expect(screen.queryByText('Free proposals')).toBeNull()
    })

    it('blocks adding when the actions run at once and the treasury is short', async () => {
        const mode = subDao({treasury: [{denom: 'ubze', amount: '30000000000'}], runsNow: true, addLabel: 'Add to the list'})
        renderSub(mode)
        await stakersToReview()
        expect(screen.getByTestId('fee-amount').textContent).toBe("Paid from Hive Council's treasury now: 50,000 BZE, burned")
        expect(screen.getByTestId('treasury-short').textContent).toBe('The treasury holds 30,000 BZE; the fee is 50,000 BZE. Add funds first: this runs now, all or nothing.')
        expect((screen.getByRole('button', {name: /Add to the list/}) as HTMLButtonElement).disabled).toBe(true)
    })

    it('says so when the treasury could not be read', async () => {
        renderSub(subDao({treasury: null}))
        await stakersToReview()
        expect(screen.getByTestId('fee-balance').textContent).toBe('The treasury could not be read right now.')
    })

    it('reopens a draft on Review (Edit)', async () => {
        const first = subDao()
        renderSub(first)
        await stakersToReview()
        fireEvent.click(screen.getByRole('button', {name: /Add to proposal/}))
        const {draft} = (first.onAdd as ReturnType<typeof vi.fn>).mock.calls[0][0]
        cleanup()

        renderSub(subDao({startAt: 'review'}), {draft})
        await screen.findByTestId('review')
        expect(current()).toBe('step-review')
        expect(screen.getByTestId('review-name').textContent).toBe('Bounty Board')
    })
})
