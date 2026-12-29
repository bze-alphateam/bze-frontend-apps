'use client';

import {useEffect} from 'react';
import {Box, chakra, Flex, NativeSelect} from '@chakra-ui/react';
import {LuArrowDownLeft, LuArrowLeftRight, LuArrowUpRight} from 'react-icons/lu';
import {AppLink, getExplorerBlockURL, getExplorerTxURL, Shimmer} from '@bze/bze-ui-kit';
import {Pagination, PrevNext} from '@/components/ui/pagination';
import {useNow} from '@/hooks/useNow';
import {usePagedList} from '@/hooks/usePagedList';
import {useTreasuryUrl} from '@/hooks/useTreasuryUrl';
import {historyTime} from '@/lib/dao-history';
import {formatDateTime} from '@/lib/format';
import {clampPage, cursorCount, rangeCount} from '@/lib/pagination';
import {
    ACTIVITY_CATEGORIES, categoryWord, describeActivity, loadTreasuryPage, TREASURY_PAGE,
    type ActivityCategory, type TreasuryPage, type TreasuryScan,
} from '@/lib/treasury-activity';
import {FilterSwitch} from '../home-filters';
import {Card} from './bits';
import {ScanRetry} from './panel';
import {useCoinFormat} from './use-coin-format';

interface TreasuryTabProps {
    scan: TreasuryScan;
    daoId: string;
    daoAddress: string;
    /** The tokens the treasury holds now: the token filter's choices. */
    denoms: string[];
    nameOf: (address: string) => string | undefined;
}

/** One height for the row's controls: a full touch target on a phone, the home filters' 40 px above it. */
const FILTER_H = {base: '44px', md: '40px'};

interface FilterSelectProps {
    /** The accessible name; the row shows no labels. */
    label: string;
    value: string;
    onChange: (value: string) => void;
    options: {value: string; label: string}[];
    testId: string;
}

/** A filter's dropdown: two share a row on a phone, a fixed width from md up; a long value ends in an ellipsis. */
const FilterSelect = ({label, value, onChange, options, testId}: FilterSelectProps) => (
    <NativeSelect.Root flex={{base: '1 1 130px', md: 'none'}} w={{base: 'auto', md: '200px'}} minW="0">
        <NativeSelect.Field
            aria-label={label}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            h={FILTER_H}
            borderRadius="12px"
            borderColor="hg.lineStrong"
            fontSize="14px"
            fontWeight="500"
            textOverflow="ellipsis"
            cursor="pointer"
            data-testid={testId}
        >
            {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </NativeSelect.Field>
        <NativeSelect.Indicator />
    </NativeSelect.Root>
);

/**
 * The money that moved in and out of the DAO's account, newest first, in one card: the filters (kind, token, money in
 * only), then one row per transaction (or block) with its time, what it was, the change to each balance and an Explorer
 * link. Numbered pages with Scan's total (`?tab=treasury&page=2`, the filters next to it), Prev / Next with an older Scan;
 * Scan is the only source, so a failure offers a retry.
 */
export const TreasuryTab = ({scan, daoId, daoAddress, denoms, nameOf}: TreasuryTabProps) => {
    const nowMs = useNow();
    const coins = useCoinFormat();
    const {query, pushPage, replacePage, setFilters} = useTreasuryUrl(daoId);
    const filters = {category: query.category, denom: query.denom, incoming: query.incoming};
    const scope = `${daoId}|${filters.category ?? ''}|${filters.denom ?? ''}|${filters.incoming ? 1 : 0}`;
    const list = usePagedList<TreasuryPage>(scope, query.page, TREASURY_PAGE, (position) => loadTreasuryPage(scan, daoAddress, filters, position), daoId);

    const lastPage = list.pastEnd;
    useEffect(() => {
        if (lastPage !== null) replacePage(lastPage);
    }, [lastPage, replacePage]);

    const loading = list.loading || list.pastEnd !== null;
    const failed = !!list.error;
    const items = list.items;
    const empty = !loading && !failed && items.length === 0;
    const filtered = !!(filters.category || filters.denom || filters.incoming);
    const tokens = filters.denom && !denoms.includes(filters.denom) ? [...denoms, filters.denom] : denoms;

    const footer = () => {
        if (empty || failed) return null;
        const count = (text: string) => (list.loading ? ' ' : text);
        if (list.mode === 'pages' && list.pages !== null) {
            const shown = clampPage(query.page, list.pages);
            return (
                <Pagination
                    page={shown}
                    pages={list.pages}
                    onPage={pushPage}
                    busy={list.loading}
                    count={count(rangeCount({page: shown, pageSize: TREASURY_PAGE, rows: items.length, total: list.total ?? 0, one: 'transaction', many: 'transactions'}))}
                />
            );
        }
        if (list.mode === 'cursor') {
            return <PrevNext hasPrev={list.hasPrev} hasNext={list.hasNext} onPrev={list.goPrev} onNext={list.goNext} busy={list.loading} count={count(cursorCount(list.page))} />;
        }
        return null;
    };

    return (
        <Card gap="12px" testId="treasury-tab">
            <Flex gap="10px" wrap="wrap" align="center" data-testid="treasury-filters">
                <FilterSelect
                    label="Kind"
                    value={filters.category ?? ''}
                    onChange={(value) => setFilters({category: (value || null) as ActivityCategory | null})}
                    options={[{value: '', label: 'All kinds'}, ...ACTIVITY_CATEGORIES.map((c) => ({value: c, label: categoryWord(c)}))]}
                    testId="treasury-category"
                />
                <FilterSelect
                    label="Token"
                    value={filters.denom ?? ''}
                    onChange={(value) => setFilters({denom: value || null})}
                    options={[{value: '', label: 'All tokens'}, ...tokens.map((d) => ({value: d, label: coins.ticker(d)}))]}
                    testId="treasury-denom"
                />
                {/* on a phone the switch takes its own line */}
                <Box display="flex" flexBasis={{base: '100%', md: 'auto'}}>
                    <FilterSwitch label="Money in only" checked={filters.incoming} onChange={(incoming) => setFilters({incoming})} testId="treasury-incoming" h={FILTER_H} />
                </Box>
            </Flex>
            {loading && <Shimmer h="80px" borderRadius="12px" aria-hidden />}
            {!loading && failed && <ScanRetry what="The treasury's activity" onRetry={list.retry} />}
            {empty && (
                <chakra.p m="0" fontSize="14px" color="fg.muted" data-testid="treasury-empty">
                    {filtered ? 'Nothing matches these filters.' : "No money has moved in or out of this DAO's treasury yet."}
                </chakra.p>
            )}
            {!loading && items.length > 0 && (
                <chakra.ol m="0" p="0" listStyleType="none">
                    {items.map((row, i) => {
                        const described = describeActivity(row, {formatCoin: coins.format, nameOf});
                        const href = row.tx_hash ? getExplorerTxURL(row.tx_hash) : getExplorerBlockURL(row.height);
                        const when = historyTime(row.time, nowMs);
                        const ins = described.amounts.some((a) => a.direction === 'in');
                        const outs = described.amounts.some((a) => a.direction === 'out');
                        const Icon = ins && !outs ? LuArrowDownLeft : outs && !ins ? LuArrowUpRight : LuArrowLeftRight;
                        return (
                            <chakra.li
                                key={`${row.height}-${row.tx_index}`}
                                display="grid"
                                gridTemplateColumns={{base: '36px minmax(0, 1fr)', md: '120px 40px minmax(0, 1fr) auto'}}
                                gap={{base: '4px 12px', md: '14px'}}
                                alignItems="flex-start"
                                pt={i === 0 ? '6px' : '16px'}
                                pb="16px"
                                borderTopWidth={i === 0 ? '0' : '1px'}
                                borderColor="hg.divider"
                                data-testid="treasury-item"
                            >
                                <chakra.span display={{base: 'none', md: 'block'}} fontSize="13px" color="hg.text.faint" pt="9px" title={formatDateTime(row.time, new Date(nowMs))}>{when}</chakra.span>
                                <chakra.span boxSize="36px" borderRadius="10px" bg="color-mix(in srgb, var(--chakra-colors-hg-accent) 12%, transparent)" color="hg.link" display="inline-flex" alignItems="center" justifyContent="center" aria-hidden>
                                    <Icon size={17} />
                                </chakra.span>
                                <Flex direction="column" gap="3px" minW="0">
                                    <chakra.span display={{base: 'block', md: 'none'}} fontSize="12px" color="hg.text.faint">{when}</chakra.span>
                                    <chakra.strong fontSize="15px" overflowWrap="anywhere" data-testid="treasury-title">{described.title}</chakra.strong>
                                    <chakra.span fontSize="14px" color="hg.text.secondary" overflowWrap="anywhere" data-testid="treasury-amounts">
                                        {described.amounts.length > 0 ? described.amounts.map((a) => a.text).join(' · ') : 'No balance change'}
                                    </chakra.span>
                                    {described.failed && <chakra.span fontSize="12px" color="hg.text.faint" data-testid="treasury-failed">The transaction failed</chakra.span>}
                                </Flex>
                                <chakra.span pt={{base: '0', md: '5px'}} gridColumn={{base: '2', md: 'auto'}} data-testid="treasury-link">
                                    <AppLink app="explorer" href={href}>Explorer</AppLink>
                                </chakra.span>
                            </chakra.li>
                        );
                    })}
                </chakra.ol>
            )}
            {footer()}
        </Card>
    );
};
