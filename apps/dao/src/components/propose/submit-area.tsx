'use client';

import type {ReactNode} from 'react';
import NextLink from 'next/link';
import {Button, chakra, Flex} from '@chakra-ui/react';
import {LuExternalLink} from 'react-icons/lu';
import {getExplorerTxURL, hgVariant, Notice} from '@bze/bze-ui-kit';
import type {Dao, DaoCoin} from '@bze/bze-ui-kit';
import {daoTabHref} from '@/lib/dao-tabs';
import {LEDGER_NOTE_SHORT} from '@/lib/ledger-note';
import type {CostRow, Requirement} from '@/lib/propose/cost';
import {blockAdvice, proposeBlock, type ProposerStatus} from '@/lib/propose/eligibility';
import type {SubmitState} from '@/hooks/useProposalSubmit';
import {NeutralNote} from './neutral-note';

interface Props {
    dao: Pick<Dao, 'id' | 'name' | 'type' | 'config'>;
    wallet: string | null;
    status: ProposerStatus | null;
    ready: boolean;
    short: boolean;
    /** What still keeps the proposal from being sent, in one sentence (the first problem of the form). */
    problem: string | undefined;
    state: SubmitState;
    /** Deposit and Cost (`costRows`). */
    rows: CostRow[];
    /** What the wallet needs of each token, with its balance (`summarizeCost`). */
    requirements: Requirement[];
    /** Whether the wallet's balances are known (the "You hold" rows). */
    balancesKnown: boolean;
    formatCoin: (coin: DaoCoin) => string;
    /** The proposals in voting and the most the DAO may have, when they were read. */
    slots: {open: number; max: number} | null;
    /** Where a wallet without stake goes to stake (a stakers' DAO), when known. */
    stakeHref: string | null;
    /** The ticker of the first staking source, named in the no-stake note, when known. */
    stakeTicker: string | null;
    onSubmit: () => void;
    onCheck: () => void;
    onAllowResubmit: () => void;
}

const HashLink = ({hash}: {hash: string}) => (
    <chakra.a href={getExplorerTxURL(hash)} target="_blank" rel="noopener noreferrer" color="hg.link" textDecoration="underline" overflowWrap="anywhere" data-testid="tx-hash">
        {hash}
    </chakra.a>
);

const Row = ({label, first, testId, desktopOnly, children}: {label: string; first: boolean; testId?: string; desktopOnly?: boolean; children: ReactNode}) => (
    <chakra.div display={desktopOnly ? {base: 'none', md: 'grid'} : 'grid'} gridTemplateColumns={{base: '1fr auto', md: '110px 1fr'}} gap="16px" py={{base: '6px', md: '7px'}} borderTopWidth={first ? '0' : '1px'} borderColor="hg.divider" data-testid={testId}>
        <chakra.dt fontSize="13px" color="fg.muted">{label}</chakra.dt>
        <chakra.dd m="0" fontSize="13px" lineHeight="1.5" color="fg" minW="0" overflowWrap="anywhere" textAlign={{base: 'end', md: 'start'}}>{children}</chakra.dd>
    </chakra.div>
);

/**
 * "Before you submit" (board F1's aside): why the wallet cannot propose (nothing when it can), the deposit, the
 * cost, the wallet's balance, the open proposals and the send button; then where the last attempt stands.
 */
export const SubmitArea = ({dao, wallet, status, ready, short, problem, state, rows, requirements, balancesKnown, formatCoin, slots, stakeHref, stakeTicker, onSubmit, onCheck, onAllowResubmit}: Props) => {
    const working = state.phase === 'working';
    const locked = state.phase === 'unconfirmed' || state.phase === 'done';

    // the same title as the New proposal button and the composer's top (`proposeBlock`), with a shorter message
    const block = proposeBlock(status, stakeTicker);
    let gate: ReactNode = null;
    if (!wallet) {
        gate = <NeutralNote testId="gate-wallet">Connect your wallet to submit this proposal.</NeutralNote>;
    } else if (status?.kind === 'blocked' && block) {
        gate = <div data-testid="gate-blocked" data-cause={status.cause}><Notice status="warning" title={block.title}>{blockAdvice(block.cause, stakeTicker)}</Notice></div>;
    } else if (status?.kind === 'not-a-voter' && block) {
        gate = (
            <NeutralNote
                testId="gate-not-a-voter"
                title={block.title}
                aside={status.cause === 'no-stake' && stakeHref ? (
                    <chakra.a href={stakeHref} target="_blank" rel="noopener noreferrer" display="inline-flex" alignItems="center" gap="6px" fontSize="14px" fontWeight="500" color="hg.link" whiteSpace="nowrap" data-testid="stake-on-dex">
                        Stake on DEX<LuExternalLink size={14} aria-hidden />
                    </chakra.a>
                ) : undefined}
            >
                {blockAdvice(block.cause, stakeTicker)}
            </NeutralNote>
        );
    }
    const held = balancesKnown && wallet ? requirements.filter((r) => r.balance !== null) : [];

    return (
        <chakra.section
            aria-labelledby="submit-title"
            bg="hg.card"
            bgImage="linear-gradient(160deg, var(--chakra-colors-app-subtle), var(--chakra-colors-hg-card) 55%)"
            borderWidth="1px"
            borderColor="app.border"
            borderRadius="20px"
            boxShadow="hg.featured"
            p={{base: '16px', md: '24px'}}
            display="flex"
            flexDirection="column"
            gap={{base: '10px', md: '14px'}}
            minW="0"
            data-testid="submit-panel"
        >
            <chakra.h2 id="submit-title" m="0" fontSize="17px" fontWeight="700">Before you submit</chakra.h2>
            {gate}
            <chakra.dl m="0" display="flex" flexDirection="column" data-testid="cost-list">
                {rows.map((row, i) => (
                    <Row key={row.label} label={row.label} first={i === 0} testId={{Deposit: 'cost-deposit', Cost: 'cost-cost'}[row.label]}>
                        <span data-testid="cost-value">{row.value}</span>
                        {row.detail && <chakra.span display="block" fontSize="12px" color="fg.muted" data-testid="cost-detail">{row.detail}</chakra.span>}
                    </Row>
                ))}
                {held.map((r) => (
                    <Row key={r.denom} label="You hold" first={false} testId="cost-balance">
                        {formatCoin({denom: r.denom, amount: r.balance ?? '0'})}
                        {r.missing !== null
                            ? <chakra.span color="hg.danger.text">{` · ${formatCoin({denom: r.denom, amount: r.missing})} missing`}</chakra.span>
                            : <chakra.span color="hg.success.text" aria-label="enough">{' ✓'}</chakra.span>}
                    </Row>
                ))}
                {/* board I5: a phone does not show it */}
                {slots && <Row label="Open proposals" first={false} desktopOnly testId="proposal-slots">{`${slots.open.toLocaleString('en-US')} of ${slots.max.toLocaleString('en-US')}`}</Row>}
            </chakra.dl>
            {!gate && (
                <Flex direction="column" gap="8px">
                    <Button
                        variant={hgVariant('primary')}
                        w="100%"
                        h={{base: '44px', md: '48px'}}
                        fontSize="15px"
                        disabled={!ready || short || working || locked}
                        loading={working}
                        loadingText="Confirm in your wallet"
                        onClick={onSubmit}
                        whiteSpace="normal"
                        data-testid="submit-proposal"
                    >
                        Submit proposal
                    </Button>
                    {!ready && problem && <chakra.p m="0" fontSize="13px" color="fg.muted" data-testid="submit-problem">{problem}</chakra.p>}
                    {ready && short && <chakra.p m="0" fontSize="13px" color="hg.danger.text">Your balance does not cover the cost and the deposit.</chakra.p>}
                    <chakra.p m="0" fontSize="12px" color="hg.text.faint" data-testid="ledger-note">{LEDGER_NOTE_SHORT}</chakra.p>
                </Flex>
            )}

            {state.phase === 'failed' && (
                <Notice status="danger">
                    <span data-testid="submit-failed">{state.message}</span>
                    {state.hash && <> Transaction <HashLink hash={state.hash} /></>}
                </Notice>
            )}
            {state.phase === 'unconfirmed' && (
                <Flex direction="column" gap="8px" data-testid="submit-unconfirmed">
                    <Notice status="warning">
                        <span>{state.message}</span>
                        {' '}The proposal may still be created: look for it in the DAO&apos;s proposals or in the explorer before submitting again.
                        {state.hash ? <> Transaction <HashLink hash={state.hash} /></> : ' The transaction hash was not available.'}
                    </Notice>
                    {state.note && <chakra.p m="0" fontSize="13px" color="fg.muted" data-testid="submit-note">{state.note}</chakra.p>}
                    <Flex gap="16px" wrap="wrap" align="center">
                        {state.hash && <chakra.button type="button" color="hg.link" fontWeight="600" cursor="pointer" onClick={onCheck} data-testid="submit-check">Ask the node about it</chakra.button>}
                        <chakra.a asChild color="hg.link" fontWeight="600"><NextLink href={daoTabHref(dao.id, 'proposals')}>Check the DAO&apos;s proposals</NextLink></chakra.a>
                    </Flex>
                    <chakra.button type="button" alignSelf="flex-start" color="fg.muted" fontSize="13px" textDecoration="underline" cursor="pointer" onClick={onAllowResubmit} data-testid="submit-again">
                        I checked: it did not land, let me submit again
                    </chakra.button>
                </Flex>
            )}
            {state.phase === 'done' && (
                <Notice status="success">
                    <span data-testid="submit-done">
                        {state.proposalId ? `Proposal #${state.proposalId} was created. Opening it…` : 'The proposal was created.'}
                    </span>
                    {!state.proposalId && <> <chakra.a asChild color="hg.link" fontWeight="600"><NextLink href={daoTabHref(dao.id, 'proposals')}>Find it in the DAO&apos;s proposals</NextLink></chakra.a></>}
                </Notice>
            )}
        </chakra.section>
    );
};
