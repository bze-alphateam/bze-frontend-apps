'use client';

import {useState, type ReactNode} from 'react';
import NextLink from 'next/link';
import {chakra, Flex} from '@chakra-ui/react';
import {LuCircleCheck} from 'react-icons/lu';
import {useAsync} from '@/hooks/useAsync';
import {describeControl, type ControlStep} from '@/lib/dao-control';
import {waitingForDaoText} from '@/lib/dao-nominations';
import {loadSubDaoCounts, loadSubDaos, SUBDAO_PREVIEW, subDaoOpenText, type SubDaoDeps} from '@/lib/dao-subdaos';
import {daoTabHref} from '@/lib/dao-tabs';
import type {ScanDaoDetail} from '@/lib/dao-types';
import type {DaoView} from '@/lib/dao-view-loader';
import {Card, CopyAddress, Eyebrow, Pill} from './bits';
import {AddressLine} from './panel';
import {AppLink, getExplorerAccountURL, truncateAddress} from '@bze/bze-ui-kit';
import {governancePill} from './header';
import {useCoinFormat} from './use-coin-format';

type NameOf = (address: string) => string | undefined;

const same = (a: string, b: string | null): boolean => !!b && a !== '' && a.toLowerCase() === b.toLowerCase();

/** One label → value item; what else the value has to say goes under it. */
const Item = ({label, testId, kind, value, children}: {label: string; testId: string; kind?: string; value: ReactNode; children?: ReactNode}) => (
    <chakra.div display="grid" gridTemplateColumns={{base: '72px minmax(0, 1fr)', md: 'auto minmax(0, 1fr)'}} gap="12px" alignItems="start" minW="0" data-testid={testId} data-kind={kind}>
        <chakra.dt minH="28px" display="flex" alignItems="center"><Eyebrow>{label}</Eyebrow></chakra.dt>
        <chakra.dd m="0" display="flex" flexDirection="column" gap="4px" minW="0" fontSize="15px">
            <Flex minH="28px" align="center" gap="6px" minW="0">{value}</Flex>
            {children}
        </chakra.dd>
    </chakra.div>
);

const Line = ({children}: {children: ReactNode}) => <chakra.span fontSize="13px" lineHeight="1.5" color="fg.muted">{children}</chakra.span>;

const Step = ({step, nameOf}: {step: ControlStep; nameOf: NameOf}) => {
    if (step.kind === 'dao') {
        return step.dao
            ? <chakra.a asChild color="hg.link" fontWeight="600" overflowWrap="anywhere"><NextLink href={daoTabHref(step.dao.id)}>{step.dao.name}</NextLink></chakra.a>
            : <AddressLine address={step.address} />;
    }
    if (step.kind === 'account') return <AddressLine address={step.address} name={nameOf(step.address)} />;
    if (step.kind === 'loop') return <span>{`back to ${step.dao?.name ?? step.address}`}</span>;
    if (step.kind === 'cap') return <span>{`the 16th DAO${step.dao ? `, ${step.dao.name}` : ''}`}</span>;
    return <span>{`voters of ${step.of.dao?.name ?? 'the last DAO'}`}</span>;
};

/** Beside the plain account that ends up in control: it needs no vote. */
const ExternalTag = () => (
    <Pill tone="amber" title="This account can run any action as the DAO, including spending its treasury." testId="control-external">Can act without a vote</Pill>
);

/** An account as the admin: its label, else its short address in amber mono, with copy and Explorer. */
const AdminAccount = ({address, name, external}: {address: string; name: string | undefined; external: boolean}) => (
    <Flex gap="4px 10px" align="center" wrap="wrap" minW="0">
        <chakra.strong
            color="hg.warning.text"
            fontFamily={name ? undefined : 'mono'}
            fontWeight={name ? '700' : '500'}
            title={address}
            overflowWrap="anywhere"
            data-testid="control-headline"
        >
            {name ?? truncateAddress(address)}
        </chakra.strong>
        <Flex align="center" gap="2px">
            <CopyAddress address={address} label={`Copy address ${address}`} />
            <AppLink app="explorer" href={getExplorerAccountURL(address)}>Explorer</AppLink>
        </Flex>
        {external && <ExternalTag />}
    </Flex>
);

/** Admin: nobody (with a green check), an account (you, maybe), or a parent DAO. */
const AdminItem = ({view, wallet, detail, nameOf}: {view: DaoView; wallet: string | null; detail: ScanDaoDetail | null | undefined; nameOf: NameOf}) => {
    const {dao} = view;
    const state = describeControl(dao, view.controller.ok ? view.controller.value : null, view.knownDaos, view.unresolved);
    // the chain could not tell what the admin is: Scan's label may still say it is a DAO
    const scanDao = state.kind === 'unknown' && detail?.admin_label?.kind === 'dao' ? detail.admin_label.name : null;
    const kind = state.kind === 'self-owned' ? 'none'
        : state.kind === 'dao' || scanDao ? 'dao'
            : same(dao.admin, wallet) ? 'you'
                : state.kind;
    const parent = view.knownDaos.get(dao.admin);

    const value = {
        none: (
            <>
                <chakra.span display="inline-flex" flex="none" color="hg.success.text" aria-hidden data-testid="control-check"><LuCircleCheck size={16} /></chakra.span>
                <chakra.strong color="fg" data-testid="control-headline">{state.headline}</chakra.strong>
            </>
        ),
        you: (
            <Flex gap="4px 10px" align="center" wrap="wrap" minW="0">
                <chakra.strong color="hg.warning.text" data-testid="control-headline">
                    {'You '}
                    <chakra.span fontFamily="mono" fontWeight="500" fontSize="14px" title={dao.admin}>{truncateAddress(dao.admin)}</chakra.span>
                </chakra.strong>
                {/* a wallet is an account, also when the chain could not say what the admin is */}
                <ExternalTag />
            </Flex>
        ),
        account: <AdminAccount address={dao.admin} name={nameOf(dao.admin)} external={state.externalAccount} />,
        unknown: <AdminAccount address={dao.admin} name={nameOf(dao.admin)} external={state.externalAccount} />,
        dao: (
            <Flex gap="0 8px" align="center" wrap="wrap" minW="0">
                {parent
                    ? <chakra.a asChild fontWeight="700" color="hg.warning.text" overflowWrap="anywhere"><NextLink href={daoTabHref(parent.id)} data-testid="control-headline">{parent.name}</NextLink></chakra.a>
                    : <chakra.strong color="hg.warning.text" overflowWrap="anywhere" data-testid="control-headline">{scanDao ?? nameOf(dao.admin) ?? dao.admin}</chakra.strong>}
                <Line>Parent DAO</Line>
            </Flex>
        ),
    }[kind];

    return (
        <Item label="Admin" testId="control-admin" kind={kind} value={value}>
            {kind === 'unknown' && <Line>It could not be checked right now whether this is an account or a DAO.</Line>}
            {kind === 'dao' && (
                <>
                    {(state.steps.length > 3 || (state.steps.length > 2 && state.steps[state.steps.length - 1].kind !== 'voters')) && (
                        <Flex gap="6px 8px" align="center" wrap="wrap" fontSize="13px" data-testid="control-chain">
                            {state.steps.map((step, i) => (
                                <Flex key={i} align="center" gap="4px 8px" wrap="wrap" minW="0">
                                    {i > 0 && <span aria-hidden>→</span>}
                                    <Step step={step} nameOf={nameOf} />
                                    {state.externalAccount && step.kind === 'account' && <ExternalTag />}
                                </Flex>
                            ))}
                        </Flex>
                    )}
                    {state.note && <Line>{state.note}</Line>}
                    {!view.controller.ok && <Line>The rest of the admin chain could not be read right now.</Line>}
                </>
            )}
            {/* F7: a self-owned DAO has no Admin console, so the pending DAO nominee lives here, in an amber box */}
            {state.pending && kind === 'none' && state.pending.nomineeDao ? (
                <Flex direction="column" gap="4px" px="12px" py="10px" borderRadius="12px" borderWidth="1px" borderColor="hg.warning/38" bg="hg.warning/10" fontSize="13px" lineHeight="1.5" data-testid="control-pending">
                    <Flex gap="8px" align="center" wrap="wrap">
                        <chakra.strong color="fg" overflowWrap="anywhere">
                            {'Nominated '}
                            <chakra.a asChild color="hg.warning.text"><NextLink href={daoTabHref(state.pending.nomineeDao.id)} data-testid="control-pending-dao">{state.pending.nomineeDao.name}</NextLink></chakra.a>
                        </chakra.strong>
                        <Pill tone="amber" testId="control-pending-pill">Pending</Pill>
                    </Flex>
                    <chakra.span color="hg.text.secondary">{waitingForDaoText(state.pending.nomineeDao.name)}</chakra.span>
                </Flex>
            ) : state.pending && (
                <chakra.span fontSize="13px" lineHeight="1.5" color="hg.warning.text" overflowWrap="anywhere" data-testid="control-pending">{state.pending.text}</chakra.span>
            )}
        </Item>
    );
};

/** Voters: the member count of a member list, or the token staked in a stakers DAO's sources ("Who votes" has the rest). */
const VotersItem = ({view}: {view: DaoView}) => {
    const {dao} = view;
    const coins = useCoinFormat();

    if (dao.type === 'DAO_TYPE_STATIC_LIST') {
        const n = dao.members.length;
        return <Item label="Voters" testId="control-voters" value={<chakra.strong color="fg" data-testid="member-total">{`${n} ${n === 1 ? 'member' : 'members'}`}</chakra.strong>} />;
    }

    const tickers = view.sources.ok ? [...new Set(view.sources.value.map((s) => coins.ticker(s.stakingDenom)))] : [];
    return <Item label="Voters" testId="control-voters" value={<chakra.strong color="fg" overflowWrap="anywhere">{tickers.length > 0 ? `${tickers.join(', ')} Stakers` : 'Stakers'}</chakra.strong>} />;
};

const SubDaoOpen = ({open}: {open: number | null}) => (open === null ? null : (
    <chakra.span flex="none" fontSize="12px" color="fg.muted" whiteSpace="nowrap" fontVariantNumeric="tabular-nums" data-testid="subdao-open">{subDaoOpenText(open)}</chakra.span>
));

/** The DAOs this DAO administers, up to 5 rows and then "Show all"; nothing when there are none. */
const SubDaos = ({deps, view}: {deps: SubDaoDeps; view: DaoView}) => {
    const {dao} = view;
    const [all, setAll] = useState(false);
    const [retry, setRetry] = useState(0);
    const list = useAsync(`${dao.id}:subdaos:${retry}`, () => loadSubDaos(deps, dao));
    // the counts come from Scan once there are rows to count for; the rows never wait for them, and a failure leaves them out
    const hasRows = !!list.data && list.data.length > 0;
    const counts = useAsync(hasRows ? `${dao.id}:subdao-counts:${retry}` : null, () => loadSubDaoCounts(deps, dao));
    const openOf = (id: string): number | null => counts.data?.get(id) ?? null;

    if (list.loading) return null;
    if (list.error || !list.data) {
        return (
            <Flex gap="10px" align="center" wrap="wrap" fontSize="13px" color="fg.muted" data-testid="subdaos-error">
                <span>The SubDAOs could not be read from the chain right now.</span>
                <chakra.button type="button" color="hg.link" fontWeight="600" cursor="pointer" onClick={() => setRetry((n) => n + 1)}>Retry</chakra.button>
            </Flex>
        );
    }
    const rows = list.data;
    if (rows.length === 0) return null;
    const shown = all ? rows : rows.slice(0, SUBDAO_PREVIEW);

    return (
        <Flex direction="column" px="16px" py="4px" borderRadius="14px" borderWidth="1px" borderColor="hg.divider" data-testid="subdaos">
            <chakra.span pt="10px" pb="6px"><Eyebrow>{`SubDAOs · ${rows.length}`}</Eyebrow></chakra.span>
            {shown.map((row) => (
                <chakra.a key={row.id} asChild textDecoration="none" color="fg" _hover={{'& strong': {color: 'hg.link.hover'}}}>
                    <NextLink href={daoTabHref(row.id)} data-testid="subdao-row">
                        <Flex justify="space-between" align="center" gap="12px" py="10px" borderTopWidth="1px" borderColor="hg.divider" minW="0">
                            <Flex direction="column" gap="2px" minW="0">
                                <chakra.strong fontSize="14px" fontWeight="600" color="hg.link" overflowWrap="anywhere">{row.name}</chakra.strong>
                                <chakra.span fontSize="12px" color="hg.text.faint">{governancePill(row.type)}</chakra.span>
                            </Flex>
                            <SubDaoOpen open={openOf(row.id)} />
                        </Flex>
                    </NextLink>
                </chakra.a>
            ))}
            {!all && rows.length > SUBDAO_PREVIEW && (
                <chakra.button type="button" alignSelf="flex-start" mt="2px" mb="10px" py="4px" border="0" bg="transparent" color="hg.link" fontWeight="600" fontSize="13px" cursor="pointer" onClick={() => setAll(true)} data-testid="subdaos-all">
                    {`Show all ${rows.length}`}
                </chakra.button>
            )}
        </Flex>
    );
};

export interface ControlBoxProps {
    view: DaoView;
    wallet: string | null;
    /** Scan's detail of the DAO, for names the chain cannot give. */
    detail: ScanDaoDetail | null | undefined;
    nameOf: NameOf;
    subDaoDeps: SubDaoDeps;
}

/** Admin → who, Voters → who, side by side (stacked on a phone), then the SubDAOs. */
export const ControlBox = ({view, wallet, detail, nameOf, subDaoDeps}: ControlBoxProps) => (
    <Card label="Control" testId="control-panel">
        <chakra.dl m="0" display="grid" gridTemplateColumns={{base: 'minmax(0, 1fr)', md: 'repeat(2, minmax(0, 1fr))'}} gap={{base: '6px', md: '24px'}}>
            <AdminItem view={view} wallet={wallet} detail={detail} nameOf={nameOf} />
            <VotersItem view={view} />
        </chakra.dl>
        <SubDaos deps={subDaoDeps} view={view} />
    </Card>
);
