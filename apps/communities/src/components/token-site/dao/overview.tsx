'use client';

import React, {Fragment, useId, useState} from "react";
import {Box, chakra, Flex} from "@chakra-ui/react";
import {LuArrowRight, LuChevronDown, LuChevronUp} from "react-icons/lu";
import {
    type Dao,
    describeRules,
    describeVotingPower,
    memberPreview,
    membersCount,
    noWeightReason,
    type RuleRow,
    stakingDenomFor,
    totalVotingPower,
    truncateAddress,
    useNow,
} from "@bze/bze-ui-kit";

import {useCoinFormat} from "@/hooks/token-site/useCoinFormat";
import {useConnectedWallet} from "@/hooks/token-site/useConnectedWallet";
import {useMyDaoPower, useProgramPrizes, useSubDaoCounts, useVoterDenoms} from "@/hooks/token-site/useDaoReads";
import {tokenDaoPath, tokenHolderPath, tokenSectionPath} from "@/lib/token-activity/routes";
import {hasNoVoters, isPositive, myVoteOn, openRows, powerShare, sourceTitles, unlockText, votersText} from "@/lib/token-site/dao";
import {manageStart, votersStart} from "@/lib/token-site/propose-start";

import {Shimmer} from "../activity/parts";
import {TsButton, TsLink, TsLinkButton, ts, tsLabel} from "../kit";
import {BigValue, DaoCard, DaoPill, type DaoRow, DaoRows, mono, Muted, SubDaoIcon, TextButton, TextLink, Unread} from "./bits";
import {NewProposalButton} from "./new-proposal-button";
import {OpenProposal, RowAction} from "./proposal-row";
import {TreasuryCard} from "./treasury-card";
import type {DaoPageModel} from "./types";

type MyPower = ReturnType<typeof useMyDaoPower>;
type Wallet = ReturnType<typeof useConnectedWallet>;

const topLine = {borderTopWidth: "1px", borderTopStyle: "solid", borderTopColor: ts.border} as const;

function OpenProposalsCard({model, wallet, power}: { model: DaoPageModel; wallet: string | undefined; power: MyPower }) {
    const nowMs = useNow();
    const {asset, parent, view: {dao, openProposals}} = model;
    const pageOf = (proposal: string) => tokenDaoPath(asset.denom, {dao: parent && dao.id, proposal});
    if (!openProposals.ok) {
        return <DaoCard title="Open proposals"><Unread what="the open proposals" onRetry={model.reload}/></DaoCard>;
    }

    const rows = openRows(openProposals.value);
    return (
        <DaoCard title="Open proposals" gap="16px" aside={<NewProposalButton denom={asset.denom} dao={parent && dao.id}/>}>
            {rows.length === 0 && <chakra.span color={ts.muted}>No open proposals</chakra.span>}
            {rows.map((row) => (
                <Box key={row.id} {...topLine} pt="16px">
                    <OpenProposal
                        row={row}
                        type={dao.type}
                        nowMs={nowMs}
                        href={pageOf(row.id)}
                        aside={(
                            <RowAction
                                row={row}
                                nowMs={nowMs}
                                href={pageOf(row.id)}
                                vote={wallet ? myVoteOn(dao, row.id, power.power, power.votedOn(row.id)) : undefined}
                            />
                        )}
                    />
                </Box>
            ))}
            <Box {...topLine} pt="12px">
                <TextLink href={tokenDaoPath(asset.denom, {dao: parent && dao.id, tab: "proposals"})}>
                    All proposals
                    <LuArrowRight size={14} aria-hidden="true"/>
                </TextLink>
            </Box>
        </DaoCard>
    );
}

/** A DAO without voters: its admin acts for it. */
function NoVotersCard({parent, view: {dao}}: Pick<DaoPageModel, "parent" | "view">) {
    return (
        <DaoCard title="Proposals">
            <chakra.p m="0" color={ts.muted}>
                {parent?.proposeHref ? `Nobody votes here yet. ${parent.name} acts for it by proposal.` : "Nobody votes here yet."}
            </chakra.p>
            {parent?.proposeHref && (
                <Flex wrap="wrap" gap="12px">
                    <TsLinkButton href={parent.proposeHref(manageStart(dao.id))}>{`Propose for ${dao.name}`}</TsLinkButton>
                    <TsLinkButton variant="ghost" href={parent.proposeHref(votersStart(dao.id))}>Propose its voters</TsLinkButton>
                </Flex>
            )}
        </DaoCard>
    );
}

function PowerCard({model, wallet, power}: { model: DaoPageModel; wallet: Wallet; power: MyPower }) {
    const coins = useCoinFormat();
    const {asset, view, parent, reload} = model;
    const {dao, openProposals, sources} = view;
    const proposals = openProposals.ok ? openProposals.value : [];
    // The token's own DAO always counts the token, also when its sources could not be read.
    const denom = stakingDenomFor(sources.ok ? sources.value : [], proposals.map((p) => p.pinned_electorate)) ?? (parent ? undefined : asset.denom);

    if (!wallet.wallet) {
        return (
            <DaoCard title="Your voting power" featured>
                <TsButton onClick={wallet.connect}>Connect</TsButton>
            </DaoCard>
        );
    }
    if (!power.power) {
        return (
            <DaoCard title="Your voting power" featured>
                {power.isError ? <Unread what="your voting power" onRetry={power.reload}/> : <Shimmer h="36px" w="60%"/>}
            </DaoCard>
        );
    }

    // Without the token the stake is only a raw number, which means nothing to anyone.
    if (dao.type === "DAO_TYPE_STAKE" && !denom) {
        return <DaoCard title="Your voting power" featured><Unread what="your voting power" onRetry={reload}/></DaoCard>;
    }
    const amount = (base: string) => (denom ? coins.amountOf(denom, base) : "—");

    const mine = describeVotingPower(dao.type, power.power, (id) => proposals.find((p) => p.id === id)?.title, power.votedOn);
    const share = mine.stake && sources.ok && mine.role.active ? powerShare(mine.current, totalVotingPower(sources.value)) : undefined;
    const rows: DaoRow[] = [
        ...(share ? [{id: "share", label: "Share", value: share}] : []),
        ...mine.lines.map((line): DaoRow => {
            const vote = myVoteOn(dao, line.proposalId, power.power, power.votedOn(line.proposalId));
            const words = vote.kind === "unknown" ? [] : [vote.text];
            return {
                id: `on-${line.proposalId}`,
                label: `On #${line.proposalId}`,
                value: [...(line.value.kind === "weight" ? [amount(line.value.amount)] : []), ...words].join(" · ") || "—",
            };
        }),
    ];

    return (
        <DaoCard title="Your voting power" featured aside={<DaoPill>{mine.role.label}</DaoPill>}>
            <BigValue>
                {mine.stake && denom ? `${amount(mine.current)} ${coins.ticker(denom)}` : mine.role.active ? "1 vote" : "No vote"}
            </BigValue>
            {rows.length > 0 && <DaoRows rows={rows}/>}
            {mine.notes.map((note) => <Muted key={note}>{note}</Muted>)}
            {mine.zeroWeight.length > 0 && <Muted>{noWeightReason(dao.type, dao.name)}</Muted>}
            {mine.stake && denom === asset.denom && (
                <TsLinkButton variant="ghost" href={tokenSectionPath(asset.denom, "stake")}>
                    {isPositive(mine.current) ? "Stake more" : `Stake ${asset.ticker}`}
                </TsLinkButton>
            )}
        </DaoCard>
    );
}

function VotersCard({model, wallet}: { model: DaoPageModel; wallet: string | undefined }) {
    const coins = useCoinFormat();
    const [showAll, setShowAll] = useState(false);
    const {asset, view: {dao, sources}, reload} = model;
    const prizeOf = useProgramPrizes(sources.ok ? sources.value.flatMap((source) => (source.kind === "sr" ? [source.id] : [])) : []);

    if (dao.type === "DAO_TYPE_STATIC_LIST") {
        const {shown, hidden} = memberPreview(dao.members, showAll);
        return (
            <DaoCard title="Who votes" aside={<strong>{membersCount(dao.members.length)}</strong>}>
                <DaoRows rows={shown.map((member) => ({
                    id: member,
                    label: <TsLink href={tokenHolderPath(asset.denom, member)} title={member} {...mono} color={ts.fg} textDecoration="none">{truncateAddress(member)}</TsLink>,
                    value: member === wallet ? "You" : "",
                }))}/>
                {hidden > 0 && <TextButton alignSelf="flex-start" onClick={() => setShowAll(true)}>{`Show all ${dao.members.length}`}</TextButton>}
            </DaoCard>
        );
    }
    if (!sources.ok) {
        return <DaoCard title="Who votes"><Unread what="who votes" onRetry={reload}/></DaoCard>;
    }

    const denom = stakingDenomFor(sources.value, []);
    const titles = sourceTitles(sources.value, (id) => {
        const prize = prizeOf(id);
        return prize && coins.ticker(prize);
    });
    return (
        <DaoCard title="Who votes" aside={denom && <strong>{coins.format({denom, amount: totalVotingPower(sources.value)})}</strong>}>
            <DaoRows rows={sources.value.map((source, i) => ({
                id: source.kind === "sr" ? `sr-${source.id}` : "dr",
                label: titles[i],
                value: coins.format({denom: source.stakingDenom, amount: source.staked}),
                sub: unlockText(source),
            }))}/>
        </DaoCard>
    );
}

/** Rows with the captions that stand above some of them. */
function RuleRows({rows}: { rows: RuleRow[] }) {
    const groups: RuleRow[][] = [];
    for (const row of rows) {
        if (groups.length === 0 || row.caption) groups.push([row]);
        else groups[groups.length - 1].push(row);
    }

    return groups.map((group) => (
        <Fragment key={group[0].id}>
            {group[0].caption && <Muted {...topLine} pt="9px">{group[0].caption}</Muted>}
            <DaoRows rows={group.map(({id, label, value}) => ({id, label, value}))}/>
        </Fragment>
    ));
}

function RulesCard({model}: { model: DaoPageModel }) {
    const coins = useCoinFormat();
    const [open, setOpen] = useState(false);
    const moreId = useId();
    const {dao, params} = model.view;
    const [voting, ...more] = describeRules(dao.type, dao.config, params.ok ? params.value : null, coins.format).sections;
    const Chevron = open ? LuChevronUp : LuChevronDown;

    return (
        <DaoCard
            title="Rules"
            gap="8px"
            aside={(
                <TextButton aria-expanded={open} aria-controls={moreId} onClick={() => setOpen((was) => !was)}>
                    {open ? "Hide" : "See all rules"}
                    <Chevron size={14} aria-hidden="true"/>
                </TextButton>
            )}
        >
            <RuleRows rows={voting.rows}/>
            <Box id={moreId} display={open ? "flex" : "none"} flexDirection="column" gap="8px">
                {open && more.map((section) => (
                    <Fragment key={section.id}>
                        <chakra.span {...tsLabel} pt="12px">{section.title}</chakra.span>
                        <RuleRows rows={section.rows}/>
                        {section.note && <Muted>{section.note}</Muted>}
                    </Fragment>
                ))}
            </Box>
        </DaoCard>
    );
}

export interface SubDaosProps {
    model: DaoPageModel;
    /** Undefined until read. */
    subDaos: Dao[] | undefined;
    isError: boolean;
    onRetry: () => void;
}

/** Who votes in each SubDAO and how many of its proposals are open, in words. */
export function useSubDaoWords(dao: Dao, subDaos: Dao[]) {
    const coins = useCoinFormat();
    const counts = useSubDaoCounts(dao, subDaos.length > 0);
    const denomsOf = useVoterDenoms(subDaos);

    return (sub: Dao) => {
        const open = counts?.get(sub.id);
        return {
            noVoters: hasNoVoters(sub),
            voters: hasNoVoters(sub) ? "No voters yet" : votersText(sub, denomsOf(sub).map(coins.ticker)),
            open: open === undefined ? undefined : `${open} open`,
        };
    };
}

function SubDaosCard({model, subDaos, isError, onRetry}: SubDaosProps) {
    const {asset, view: {dao}} = model;
    const wordsOf = useSubDaoWords(dao, subDaos ?? []);

    if (!subDaos) {
        return <DaoCard title="SubDAOs">{isError ? <Unread what="the SubDAOs" onRetry={onRetry}/> : <Shimmer h="48px"/>}</DaoCard>;
    }
    return (
        <DaoCard title="SubDAOs" aside={<Muted>{`Run by ${dao.name}`}</Muted>}>
            <Box>
                {subDaos.map((sub) => {
                    const words = wordsOf(sub);
                    return (
                        <TsLink key={sub.id} href={tokenDaoPath(asset.denom, {dao: sub.id})} {...topLine} data-testid="subdao-row" display="flex" alignItems="center" gap="14px" py="14px" color={ts.fg} textDecoration="none" _hover={{opacity: 0.85}}>
                            <SubDaoIcon/>
                            <chakra.span flex="1" minW="0" display="flex" flexDirection="column">
                                <chakra.strong overflowWrap="anywhere">{sub.name}</chakra.strong>
                                <Muted>{words.voters}</Muted>
                            </chakra.span>
                            <Muted textAlign="right">{words.noVoters ? "Run by proposal" : words.open}</Muted>
                            <LuArrowRight size={16} aria-hidden="true"/>
                        </TsLink>
                    );
                })}
            </Box>
        </DaoCard>
    );
}

/** A card's place in the single column of a phone; the desktop's two columns keep their own order. */
const Place = ({phone, children}: { phone: number; children: React.ReactNode }) => (
    <Box order={{base: phone, lg: 0}} minW="0">{children}</Box>
);

/**
 * The Overview tab: the open proposals, the viewer's voting power, the treasury, the SubDAOs, who votes
 * and the rules. Two columns on a desktop; on a phone they dissolve into one, in its own order.
 */
export function Overview({subDaos, isError, onRetry, model}: SubDaosProps) {
    const {asset, view, parent} = model;
    const {dao, openProposals} = view;
    const wallet = useConnectedWallet();
    const power = useMyDaoPower(dao.id, wallet.wallet, openProposals.ok ? openProposals.value.map((p) => p.id) : []);
    const nobodyVotes = hasNoVoters(dao);
    // The boxes give way to one column on a phone, so Box: Flex would keep its own display.
    const column = {flexDirection: "column", gap: "20px", minW: "0", display: {base: "contents", lg: "flex"}} as const;
    const rules = <Place phone={6}><RulesCard model={model}/></Place>;

    return (
        <Box display="grid" gridTemplateColumns={{base: "minmax(0, 1fr)", lg: "minmax(0, 1fr) 340px"}} gap={{base: "16px", lg: "20px"}} alignItems="start">
            <Box {...column}>
                <Place phone={1}>
                    {nobodyVotes ? <NoVotersCard parent={parent} view={model.view}/> : <OpenProposalsCard model={model} wallet={wallet.wallet} power={power}/>}
                </Place>
                {subDaos?.length !== 0 && <Place phone={4}><SubDaosCard model={model} subDaos={subDaos} isError={isError} onRetry={onRetry}/></Place>}
                {parent && !nobodyVotes && <Place phone={5}><VotersCard model={model} wallet={wallet.wallet}/></Place>}
                {!nobodyVotes && rules}
            </Box>
            <Box as="aside" {...column}>
                {!nobodyVotes && <Place phone={2}><PowerCard model={model} wallet={wallet} power={power}/></Place>}
                <Place phone={3}>
                    <TreasuryCard model={model} title="Treasury">
                        {!parent && (
                            <TextLink href={tokenDaoPath(asset.denom, {tab: "treasury"})} alignSelf="flex-start">
                                See activity
                                <LuArrowRight size={14} aria-hidden="true"/>
                            </TextLink>
                        )}
                    </TreasuryCard>
                </Place>
                {/* The token's own stakers are named at the top of the page already: a phone leaves the card out. */}
                {!parent && !nobodyVotes && <Box hideBelow="lg" minW="0"><VotersCard model={model} wallet={wallet.wallet}/></Box>}
                {nobodyVotes && rules}
            </Box>
        </Box>
    );
}
