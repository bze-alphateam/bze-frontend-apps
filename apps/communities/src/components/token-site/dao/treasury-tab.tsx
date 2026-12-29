'use client';

import React, {useState} from "react";
import {Box, chakra, Flex} from "@chakra-ui/react";
import {LuArrowDownLeft, LuArrowLeftRight, LuArrowUpRight, LuChevronDown, LuCopy} from "react-icons/lu";
import {
    ACTIVITY_CATEGORIES,
    type ActivityCategory,
    categoryWord,
    clampPage,
    cursorCount,
    describeActivity,
    historyTime,
    loadTreasuryPage,
    NO_FILTERS,
    rangeCount,
    type ScanActivity,
    TREASURY_PAGE,
    type TreasuryPage,
    useNow,
    usePagedList,
} from "@bze/bze-ui-kit";

import {useCoinFormat} from "@/hooks/token-site/useCoinFormat";
import {useDaoReads} from "@/hooks/token-site/useDaoReads";
import {tokenTxPath} from "@/lib/token-activity/routes";
import {activityWords} from "@/lib/token-site/dao";

import {Shimmer, useCopy} from "../activity/parts";
import {TsButton, TsInset, TsLink, ts} from "../kit";
import {DaoCard, mono, Muted, Unread} from "./bits";
import {TreasuryCard} from "./treasury-card";
import type {DaoPageModel} from "./types";

interface FilterSelectProps {
    /** The accessible name; the row shows no labels. */
    label: string;
    value: string;
    options: { value: string; label: string }[];
    onChange: (value: string) => void;
}

function FilterSelect({label, value, options, onChange}: FilterSelectProps) {
    return (
        <Box position="relative" flex="1 1 150px" minW="0">
            <chakra.select
                aria-label={label}
                value={value}
                onChange={(event) => onChange(event.target.value)}
                w="100%"
                minH="44px"
                pl="14px"
                pr="36px"
                font="inherit"
                fontSize="15px"
                color={ts.fg}
                bg={ts.inset}
                borderWidth="1px"
                borderStyle="solid"
                borderColor={ts.borderStrong}
                borderRadius="12px"
                appearance="none"
                textOverflow="ellipsis"
                cursor="pointer"
                _focusVisible={{outline: `2px solid ${ts.pri}`, outlineOffset: "2px"}}
                // The platform's option list keeps the text colour on its own background: paint both.
                css={{"& option": {backgroundColor: ts.bg, color: ts.fg}}}
            >
                {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
            </chakra.select>
            <Box as="span" aria-hidden="true" position="absolute" right="12px" top="50%" transform="translateY(-50%)" color={ts.muted} pointerEvents="none">
                <LuChevronDown size={16}/>
            </Box>
        </Box>
    );
}

function FilterSwitch({label, checked, onChange}: { label: string; checked: boolean; onChange: (checked: boolean) => void }) {
    return (
        <Flex align="center" gap="10px" minH="44px" fontSize="14px">
            <chakra.button
                type="button"
                role="switch"
                aria-checked={checked}
                aria-label={label}
                onClick={() => onChange(!checked)}
                position="relative"
                flex="none"
                w="44px"
                h="26px"
                p="0"
                border="0"
                borderRadius="999px"
                bg={checked ? ts.gradient : ts.borderStrong}
                cursor="pointer"
                _focusVisible={{outline: `2px solid ${ts.fg}`, outlineOffset: "2px"}}
            >
                <Box
                    as="span"
                    aria-hidden="true"
                    position="absolute"
                    top="3px"
                    left={checked ? "21px" : "3px"}
                    w="20px"
                    h="20px"
                    borderRadius="50%"
                    bg={checked ? ts.onPri : ts.bg}
                    transition="left 0.15s"
                />
            </chakra.button>
            <span aria-hidden="true">{label}</span>
        </Flex>
    );
}

function ActivityRow({row, model, nowMs, first}: { row: ScanActivity; model: DaoPageModel; nowMs: number; first: boolean }) {
    const coins = useCoinFormat();
    const {asset, view: {knownDaos}} = model;
    const nameOf = (address: string) => knownDaos.get(address)?.name;
    const {title, who} = activityWords(row, nameOf);
    const {amounts, failed} = describeActivity(row, {formatCoin: coins.format, nameOf});
    const ins = amounts.some((amount) => amount.direction === "in");
    const outs = amounts.some((amount) => amount.direction === "out");
    const Icon = ins && !outs ? LuArrowDownLeft : outs && !ins ? LuArrowUpRight : LuArrowLeftRight;
    const when = historyTime(row.time, nowMs);
    const isUtc = when.endsWith(" UTC");

    const line = {
        display: "flex", alignItems: "center", gap: "14px", py: "14px", color: ts.fg,
        borderTopWidth: first ? "0" : "1px", borderTopStyle: "solid", borderTopColor: ts.border,
    } as const;
    const content = (
        <>
            <TsInset as="span" aria-hidden="true" w="40px" h="40px" borderRadius="50%" display="flex" alignItems="center" justifyContent="center" flex="none">
                <Icon size={18}/>
            </TsInset>
            <chakra.span flex="1" minW="0">
                <chakra.strong display="block" overflowWrap="anywhere">{title}</chakra.strong>
                <Muted display="block" overflowWrap="anywhere">
                    {who && `${who} · `}
                    {isUtc ? when.slice(0, -4) : when}
                    {isUtc && <chakra.span hideBelow="md"> UTC</chakra.span>}
                    {failed && " · Failed"}
                </Muted>
            </chakra.span>
            <chakra.strong display="flex" flexDirection="column" textAlign="right" whiteSpace="nowrap" fontVariantNumeric="tabular-nums">
                {amounts.length > 0 ? amounts.map((amount) => <span key={amount.text}>{amount.text}</span>) : "—"}
            </chakra.strong>
        </>
    );

    // A block's own row (money moved by no transaction) has nowhere to lead.
    return row.tx_hash
        ? <TsLink href={tokenTxPath(asset.denom, row.tx_hash)} data-testid="treasury-row" {...line} textDecoration="none" _hover={{opacity: 0.85}}>{content}</TsLink>
        : <Box data-testid="treasury-row" {...line}>{content}</Box>;
}

/** The money that moved in and out of the DAO's account, newest first, from BZE Scan. */
function ActivityCard({model}: { model: DaoPageModel }) {
    const nowMs = useNow();
    const coins = useCoinFormat();
    const {activity} = useDaoReads();
    const [filters, setFilters] = useState(NO_FILTERS);
    const [page, setPage] = useState(1);
    const {dao, treasury} = model.view;

    const scope = `${dao.id}|${filters.category ?? ""}|${filters.denom ?? ""}|${filters.incoming}`;
    const list = usePagedList<TreasuryPage>(scope, page, TREASURY_PAGE, (position) => loadTreasuryPage(activity, dao.address, filters, position), dao.id);
    // The list got shorter than the page asked: show its last page.
    if (list.pastEnd !== null && list.pastEnd !== page) setPage(list.pastEnd);

    const change = (next: Partial<typeof filters>) => {
        setFilters({...filters, ...next});
        setPage(1);
    };
    const held = treasury.ok ? treasury.value.map((coin) => coin.denom) : [];
    const denoms = filters.denom && !held.includes(filters.denom) ? [...held, filters.denom] : held;
    const loading = list.loading || list.pastEnd !== null;
    const filtered = Boolean(filters.category || filters.denom || filters.incoming);

    const numbered = list.mode === "pages" && list.pages !== null;
    const shownPage = numbered ? clampPage(page, list.pages ?? 1) : list.page;
    const hasPrev = numbered ? shownPage > 1 : list.hasPrev;
    const hasNext = numbered ? shownPage < (list.pages ?? 1) : list.hasNext;
    const count = numbered
        ? rangeCount({page: shownPage, pageSize: TREASURY_PAGE, rows: list.items.length, total: list.total ?? 0, one: "transaction", many: "transactions"})
        : cursorCount(list.page);

    const rows = () => {
        if (loading) return <Shimmer h="160px" borderRadius="12px"/>;
        if (list.error) return <Unread what="the treasury's activity" onRetry={list.retry}/>;
        if (list.items.length === 0) {
            return <chakra.span color={ts.muted}>{filtered ? "Nothing matches these filters." : "No money has moved in or out yet."}</chakra.span>;
        }
        return (
            <>
                <Box>
                    {list.items.map((row, i) => <ActivityRow key={`${row.height}-${row.tx_index}`} row={row} model={model} nowMs={nowMs} first={i === 0}/>)}
                </Box>
                <Flex wrap="wrap" align="center" justify="space-between" gap="12px">
                    <Muted>{count}</Muted>
                    {(hasPrev || hasNext) && (
                        <Flex gap="8px">
                            <TsButton variant="ghost" disabled={!hasPrev} onClick={() => (numbered ? setPage(shownPage - 1) : list.goPrev())}>Previous</TsButton>
                            <TsButton variant="ghost" disabled={!hasNext} onClick={() => (numbered ? setPage(shownPage + 1) : list.goNext())}>Next</TsButton>
                        </Flex>
                    )}
                </Flex>
            </>
        );
    };

    return (
        <DaoCard title="Activity" gap="16px">
            <Flex wrap="wrap" align="center" gap="12px" maxW="560px">
                <FilterSelect
                    label="Kind"
                    value={filters.category ?? ""}
                    options={[{value: "", label: "All kinds"}, ...ACTIVITY_CATEGORIES.map((category) => ({value: category, label: categoryWord(category)}))]}
                    onChange={(value) => change({category: (value || null) as ActivityCategory | null})}
                />
                <FilterSelect
                    label="Token"
                    value={filters.denom ?? ""}
                    options={[{value: "", label: "All tokens"}, ...denoms.map((denom) => ({value: denom, label: coins.ticker(denom)}))]}
                    onChange={(value) => change({denom: value || null})}
                />
                <FilterSwitch label="Money in only" checked={filters.incoming} onChange={(incoming) => change({incoming})}/>
            </Flex>
            {rows()}
        </DaoCard>
    );
}

function AddressCard({address}: { address: string }) {
    const {copied, copy} = useCopy(address);

    return (
        <DaoCard title="Treasury address">
            <chakra.span {...mono} overflowWrap="anywhere">{address}</chakra.span>
            <TsButton variant="ghost" onClick={copy}>
                <LuCopy size={16} aria-hidden="true"/>
                {copied ? "Copied" : "Copy address"}
            </TsButton>
        </DaoCard>
    );
}

/** The Treasury tab: what moved, what the DAO holds and the address to pay it at. A phone starts with the balance. */
export function TreasuryTab({model}: { model: DaoPageModel }) {
    return (
        <Box display="grid" gridTemplateColumns={{base: "minmax(0, 1fr)", lg: "minmax(0, 1fr) 340px"}} gap={{base: "16px", lg: "20px"}} alignItems="start">
            <Box order={{base: 2, lg: 0}} minW="0"><ActivityCard key={model.view.dao.id} model={model}/></Box>
            <Box order={{base: 1, lg: 0}} minW="0" display="flex" flexDirection="column" gap="20px">
                <TreasuryCard model={model} title="Balance" shortOnPhone/>
                <Box hideBelow="md"><AddressCard address={model.view.dao.address}/></Box>
            </Box>
        </Box>
    );
}
