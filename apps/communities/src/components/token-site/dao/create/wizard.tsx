'use client';

import React, {useEffect, useRef, useState} from "react";
import {Box, chakra, Flex} from "@chakra-ui/react";
import {LuCheck} from "react-icons/lu";
import {
    type Asset, buildCreateDaoFromDraft, type CreateDaoContext, type CreateDaoDraft, type CreateDaoStatus, type CreateDaoTx, DAO_MAX_DESCRIPTION_BYTES, DAO_MAX_NAME_BYTES,
    type DaoCreationFee, type DaoRulePresetId, LEDGER_NOTE, networkFeeText, plural, rulesFieldErrorCount, rulesPresetLabel, rulesToConfig, summarizeDaoElectorate,
    textCount, toggleDaoSource, useBalances, useCreateDao, useDaoCreationFee, validateCreateDaoStep, withFilledRules,
} from "@bze/bze-ui-kit";

import {useCoinFormat} from "@/hooks/token-site/useCoinFormat";
import {useDaoReads, useProgramPrizes} from "@/hooks/token-site/useDaoReads";
import {CREATE_STEPS, type CreateStep, rulesPresets, rulesRows, voterOptions, votersNames} from "@/lib/token-site/create-dao";
import {walletAmount} from "@/lib/token-site/wallet";

import {TsButton, TsCard, TsFeaturedCard, TsInset, TsNotice, ts, tsLabel} from "../../kit";
import {DaoCard, type DaoRow, DaoRows, Muted, TextButton} from "../bits";
import {Columns} from "../columns";
import {AreaField, Fact, Facts, Problem, TextField} from "../composer/fields";
import {Panel} from "../proposal/tx-panel";
import {Choice, CreateHero, TwoSignatures} from "./parts";
import {RulesStep} from "./rules-step";

const rowBox = {alignItems: "center", gap: "14px", minH: "60px", px: {base: "16px", md: "24px"}, py: "12px"} as const;

interface StepRowProps {
    n: number;
    label: string;
    done: boolean;
    summary?: string;
    /** Folded away on a phone. */
    folded: boolean;
    onEdit?: () => void;
}

/** A step that isn't open: done, with what was filled in, or still to come. */
const StepRow = ({n, label, done, summary, folded, onEdit}: StepRowProps) => (
    <TsCard {...rowBox} display={{base: folded ? "none" : "flex", md: "flex"}} data-testid={`create-step-${n}`}>
        {done
            ? <Box as="span" color="hg.success.text" flex="none"><LuCheck size={18} aria-label="Done"/></Box>
            : <chakra.span w="18px" flex="none" textAlign="center" fontWeight={700} color={ts.muted}>{n}</chakra.span>}
        <chakra.span flex="none" fontWeight={600} color={done ? ts.fg : ts.muted}>{label}</chakra.span>
        <chakra.span flex="1" minW="0" truncate color={ts.muted}>{done && summary}</chakra.span>
        {done && onEdit && <TextButton aria-label={`Edit ${label}`} onClick={onEdit}>Edit</TextButton>}
    </TsCard>
);

/** The open step. Its heading takes the focus when it follows another one. */
function OpenStep({n, title, focus, children}: { n: number; title: string; focus: boolean; children: React.ReactNode }) {
    const heading = useRef<HTMLHeadingElement>(null);
    useEffect(() => {
        if (focus) heading.current?.focus();
    }, [focus]);

    return (
        <TsFeaturedCard as="section" aria-labelledby="create-step-title" p={{base: "16px", md: "24px"}} display="flex" flexDirection="column" gap="18px" minW="0">
            <chakra.span {...tsLabel} color={ts.pri}>{`Step ${n} of ${CREATE_STEPS.length}`}</chakra.span>
            <chakra.h2 ref={heading} id="create-step-title" tabIndex={-1} m="0" outline="none" fontSize={{base: "22px", md: "26px"}} lineHeight="1.2" fontWeight={800}>{title}</chakra.h2>
            {children}
        </TsFeaturedCard>
    );
}

/** What creating costs, where it goes, and in what it is paid when that isn't the fee's own coin. */
function feeRows({fee, hasFee, gas, estimate, payDenom, text}: DaoCreationFee, burned: boolean, format: (coin: { denom: string; amount: string }) => string): DaoRow[] {
    const {resolvedFee} = estimate;
    return [
        hasFee
            ? {id: "creation-fee", label: "Creation fee", value: text.amount, sub: burned ? "Burned" : "Goes to the community pool"}
            : {id: "creation-fee", label: "Creation fee", value: "None"},
        ...(hasFee && resolvedFee && payDenom !== fee.denom ? [{id: "paid-in", label: "Paid as", value: `≈ ${format(resolvedFee)}`}] : []),
        {id: "network-fee", label: "Network fee", value: networkFeeText({amount: walletAmount(gas.displayAmount), ticker: gas.ticker})},
    ];
}

export interface CreateWizardProps {
    asset: Asset;
    ctx: CreateDaoContext;
    draft: CreateDaoDraft;
    onDraft: (draft: CreateDaoDraft) => void;
    step: CreateStep;
    onStep: (step: CreateStep) => void;
    /** Signs and sends; remembers the transaction as soon as it is out. */
    sign: CreateDaoTx;
    /** The chain refused the transaction sent before. */
    refused: boolean;
    /** What is already there is being read again: nothing is sent meanwhile. */
    checking: boolean;
    /** Reads right before the wallet opens whether the DAO may still be created: why not, or null. */
    beforeSend: () => Promise<string | null>;
    /** Around a submit: nothing takes the form away in between. `onSent` hears how it ended. */
    onSending: () => void;
    onSent: (status: CreateDaoStatus) => Promise<void>;
}

/** The four steps of the token's new DAO, and beside them what it will be and cost. */
export function CreateWizard({asset, ctx, draft, onDraft, step, onStep, sign, refused, checking, beforeSend, onSending, onSent}: CreateWizardProps) {
    const {denom, ticker} = asset;
    const {params, sources, nativeDenom, supplyOf} = ctx;
    const {transactions} = useDaoReads();
    const coins = useCoinFormat();
    const {getBalanceByDenom} = useBalances();
    const cost = useDaoCreationFee(params);
    const {submit, status, error} = useCreateDao({tx: sign, fetchTxEvents: transactions.events, getTxLanding: transactions.landing});
    const prizeDenomOf = useProgramPrizes(sources.flatMap((source) => (source.kind === "sr" ? [source.id] : [])));
    const prizeOf = (id: string) => {
        const prize = prizeDenomOf(id);
        return prize && coins.ticker(prize);
    };
    // Continue was pressed with something missing.
    const [asked, setAsked] = useState(false);
    const [moved, setMoved] = useState(false);
    const [unfolded, setUnfolded] = useState(false);
    const [phase, setPhase] = useState<"checking" | "sending" | null>(null);
    const working = phase !== null;
    const [thrown, setThrown] = useState<string | null>(null);
    // The step changed or another transaction was tried since the refusal was said.
    const [movedOn, setMovedOn] = useState(false);
    const isHere = useRef(false);
    useEffect(() => {
        isHere.current = true;
        return () => { isHere.current = false; };
    }, []);

    const index = CREATE_STEPS.findIndex(({id}) => id === step);
    const {electorate, rules, presetId} = draft;
    const voters = summarizeDaoElectorate(electorate, sources, denom);
    const built = rulesToConfig(rules, {...ctx, stake: true});
    const matchCtx = {depositDenom: denom, nativeDenom, supplyOf, stake: true};

    const problemOf = (id: CreateStep): string | undefined => {
        if (id === "voters") {
            if (voters.count === 0) return "Pick at least one.";
            if (!voters.live) return "Nobody stakes in these yet. Pick one that has stake.";
        }
        if (id === "rules") {
            const count = rulesFieldErrorCount(rules, {...ctx, stake: true});
            if (count > 0) return `Fix ${count} ${plural(count, "field", "fields")} to continue.`;
        }
        return validateCreateDaoStep(id, draft, ctx);
    };
    const problem = step === "review" ? CREATE_STEPS.map(({id}) => problemOf(id)).find(Boolean) : problemOf(step);

    const goTo = (next: CreateStep) => {
        setAsked(false);
        setMoved(true);
        setMovedOn(true);
        setUnfolded(false);
        onStep(next);
    };
    const send = async () => {
        const message = buildCreateDaoFromDraft(draft, ctx);
        if ("error" in message) return;
        setThrown(null);
        setMovedOn(true);
        setPhase("checking");
        const blocked = await beforeSend();
        // The page was left, or shows something else now: the wallet must not open.
        if (!isHere.current) return;
        if (blocked) {
            setThrown(blocked);
            setPhase(null);
            return;
        }
        setPhase("sending");
        onSending();
        let end: CreateDaoStatus = "failed";
        try {
            end = (await submit(message.msg)).status;
        } catch (e) {
            setThrown(e instanceof Error ? e.message : String(e));
        }
        // Not created: said at once. Else the form waits for the DAO to be read.
        if (end === "failed") setPhase(null);
        await onSent(end);
        setPhase(null);
    };
    const onNext = () => {
        if (problem) setAsked(true);
        else if (step === "review") void send();
        else goTo(CREATE_STEPS[index + 1].id);
    };

    const name = draft.name.trim();
    const names = votersNames(sources, electorate, prizeOf);
    const presetName = rulesPresetLabel(presetId, rules, matchCtx);
    const summaries: Record<CreateStep, string> = {name, voters: names, rules: presetName, review: ""};
    const reached = (id: CreateStep) => index > CREATE_STEPS.findIndex((other) => other.id === id);
    const side: DaoRow[] = [
        {id: "token", label: "Token", value: ticker},
        ...(reached("name") ? [{id: "name", label: "Name", value: name}] : []),
        ...(step === "name" ? [{id: "voters", label: "Voters", value: `${ticker} stakers`}] : reached("voters") ? [{id: "voters", label: "Voters", value: names}] : []),
        ...(reached("rules") ? [{id: "rules", label: "Rules", value: presetName}] : []),
        {id: "admin", label: "Admin", value: "Nobody"},
    ];

    const body = () => {
        switch (step) {
            case "name": {
                const nameCount = textCount(draft.name, DAO_MAX_NAME_BYTES);
                const descriptionCount = textCount(draft.description, DAO_MAX_DESCRIPTION_BYTES);
                return (
                    <>
                        <TextField label="Name" value={draft.name} onChange={(event) => onDraft({...draft, name: event.target.value})} hint={nameCount.text} over={nameCount.over}/>
                        <AreaField
                            label="Description (optional)"
                            rows={4}
                            value={draft.description}
                            onChange={(event) => onDraft({...draft, description: event.target.value})}
                            hint={descriptionCount.over ? descriptionCount.text : undefined}
                            over={descriptionCount.over}
                        />
                        <Muted>Both can change later by proposal.</Muted>
                    </>
                );
            }
            case "voters":
                return (
                    <>
                        <Flex role="group" aria-label="Voters" direction="column" gap="8px">
                            {voterOptions({sources, params, electorate, denom, ticker, prizeOf}).map((option) => (
                                <Choice
                                    key={option.key}
                                    type="checkbox"
                                    title={option.title}
                                    sub={option.sub}
                                    badge={`${coins.format({denom, amount: option.source.staked})} staked`}
                                    checked={option.selected}
                                    disabled={option.disabled}
                                    onChange={(on) => onDraft({...draft, electorate: toggleDaoSource(electorate, option.source, on)})}
                                />
                            ))}
                        </Flex>
                        <Facts><Fact label="Voting power today">{coins.format({denom, amount: voters.staked.toFixed(0)})}</Fact></Facts>
                    </>
                );
            case "rules":
                return (
                    <RulesStep
                        presets={rulesPresets(denom, supplyOf ?? (() => undefined))}
                        presetId={presetId}
                        rules={rules}
                        onPreset={(preset) => onDraft(withFilledRules(draft, preset.id as DaoRulePresetId, preset.rules, denom, supplyOf))}
                        onChange={(next) => onDraft(withFilledRules(draft, presetId, next, denom, supplyOf))}
                        ctx={{params, denom, nativeDenom, tickerOf: ctx.tickerOf, decimalsOf: ctx.decimalsOf}}
                    />
                );
            case "review":
                return (
                    <>
                        <DaoRows
                            rows={[
                                {id: "review-name", label: "Name", value: name},
                                {id: "review-voters", label: "Voters", value: `${ticker} stakers`, sub: names},
                                {id: "review-admin", label: "Admin", value: "Nobody", sub: "Changes need a vote"},
                                ...("config" in built ? rulesRows(built.config, coins.exact) : []),
                            ]}
                        />
                        <TsInset p="18px">
                            <chakra.span {...tsLabel} display="block" mb="14px">You sign twice</chakra.span>
                            <TwoSignatures ticker={ticker} fee={cost.hasFee ? cost.text.amount : "No creation fee"} current={1}/>
                        </TsInset>
                        <Muted>{"A DAO can't be deleted."}</Muted>
                    </>
                );
        }
    };

    const isReview = step === "review";
    // Without the creation fee there is nothing to press: what is missing takes the button's place. Not while sending: the fee may just have been paid.
    const short = isReview && !working && cost.cannotPay;
    const held = getBalanceByDenom(cost.fee.denom).amount;
    const refusal = refused && !movedOn ? "The chain refused the transaction. You can try again." : null;
    const failure = working ? null : (isReview ? thrown ?? (status === "failed" ? error : null) : null) ?? refusal;
    const [panelTitle, panelText] = phase === "checking"
        ? ["Checking first", `Making sure ${ticker} has no DAO yet…`]
        : status === "signing" ? ["Confirm in your wallet", "Nothing happens until you approve there."] : ["Almost there", "Looking for the DAO on the chain…"];
    const foldable = index >= 2;
    const rowOf = (n: number, folded: boolean) => {
        const {id, label} = CREATE_STEPS[n];
        return <StepRow key={id} n={n + 1} label={label} done={n < index} summary={summaries[id]} folded={folded} onEdit={working ? undefined : () => goTo(id)}/>;
    };

    return (
        <>
            <CreateHero asset={asset}/>
            <Columns
                main={(
                    <Flex direction="column" gap="12px">
                        {foldable && !unfolded && (
                            <TsCard {...rowBox} display={{base: "flex", md: "none"}}>
                                <Box as="span" color="hg.success.text" flex="none" aria-hidden="true"><LuCheck size={18}/></Box>
                                <chakra.span flex="1" fontWeight={600}>{`${index} steps done`}</chakra.span>
                                <TextButton aria-label="Show the steps done" onClick={() => setUnfolded(true)}>Show</TextButton>
                            </TsCard>
                        )}
                        {CREATE_STEPS.slice(0, index).map((_, n) => rowOf(n, foldable && !unfolded))}
                        <OpenStep key={step} n={index + 1} title={CREATE_STEPS[index].title} focus={moved}>
                            {body()}
                            {asked && <Problem>{problem}</Problem>}
                            {isReview && working && (
                                <Panel title={panelTitle} testId="create-working">
                                    <span>{panelText}</span>
                                    {phase === "sending" && status === "signing" && <Muted>Waiting for the wallet…</Muted>}
                                </Panel>
                            )}
                            {failure && <Panel tone="danger" title="The DAO was not created" testId="create-failed"><span>{failure}</span></Panel>}
                            {short && (
                                <TsNotice tone="danger" data-testid="create-short">
                                    <chakra.strong display="block">{`You need ${cost.text.amount}`}</chakra.strong>
                                    {`You hold ${coins.format({denom: cost.fee.denom, amount: held.toFixed(0)})}${held.lt(cost.fee.amount) ? "." : ", not enough for the network fee on top."}`}
                                </TsNotice>
                            )}
                            <Flex justify="space-between" gap="12px" pt="18px" borderTopWidth="1px" borderTopStyle="solid" borderTopColor={ts.border}>
                                {index > 0 ? <TsButton variant="ghost" disabled={working} onClick={() => goTo(CREATE_STEPS[index - 1].id)}>Back</TsButton> : <span/>}
                                {!short && (
                                    <TsButton disabled={isReview && (working || checking)} onClick={onNext}>
                                        {isReview ? "Create the DAO" : step === "rules" ? "Review" : "Continue"}
                                    </TsButton>
                                )}
                            </Flex>
                            {isReview && !short && <Muted fontSize="12px">{LEDGER_NOTE}</Muted>}
                        </OpenStep>
                        {CREATE_STEPS.slice(index + 1).map((_, i) => rowOf(index + 1 + i, false))}
                    </Flex>
                )}
                aside={(
                    <Flex direction="column" gap="16px" display={{base: "none", md: "flex"}}>
                        <DaoCard title="Your DAO" gap="8px"><DaoRows rows={side}/></DaoCard>
                        <DaoCard title="You will pay" gap="8px"><DaoRows rows={feeRows(cost, params.dao_creation_fee_destination !== "community_pool", coins.format)}/></DaoCard>
                    </Flex>
                )}
            />
        </>
    );
}
