'use client';

import React, {useId} from "react";
import {Box, type BoxProps, chakra, Flex, type HTMLChakraProps} from "@chakra-ui/react";
import {LuCheck, LuClock, LuNetwork, LuRotateCw, LuTriangleAlert, LuX} from "react-icons/lu";
import {linkify, type PagePill, type RowStatus} from "@bze/bze-ui-kit";

import {TsButton, TsCard, TsFeaturedCard, TsInset, TsLink, TsNotice, ts, tsLabel, tsMix} from "../kit";

export const mono = {fontFamily: "'JetBrains Mono', monospace", fontSize: "13px"} as const;

// Statuses take the shared status colours, never the kit's.
const TONES = {
    ok: {accent: "var(--chakra-colors-hg-success)", color: "hg.success.text", icon: LuCheck},
    warn: {accent: "var(--chakra-colors-hg-warning)", color: "hg.warning.text", icon: LuClock},
    alert: {accent: "var(--chakra-colors-hg-warning)", color: "hg.warning.text", icon: LuTriangleAlert},
    bad: {accent: "var(--chakra-colors-hg-danger)", color: "hg.danger.text", icon: LuX},
} as const;

export type PillTone = keyof typeof TONES;

/** A small outlined pill; a `tone` tints it and gives it its icon, `live` starts it with a dot of the primary. */
export function DaoPill({tone, live, children, ...props}: BoxProps & { tone?: PillTone; live?: boolean }) {
    const status = tone && TONES[tone];
    const Icon = status?.icon;

    return (
        <Box
            as="span"
            display="inline-flex"
            alignItems="center"
            gap="6px"
            fontSize="12px"
            lineHeight="1.3"
            fontWeight={600}
            px="10px"
            py="4px"
            borderRadius="999px"
            whiteSpace="nowrap"
            borderWidth="1px"
            borderStyle="solid"
            borderColor={status ? tsMix(status.accent, 45) : ts.borderStrong}
            bg={status ? tsMix(status.accent, 10, ts.card) : undefined}
            color={status ? status.color : live ? ts.fg : ts.muted}
            {...props}
        >
            {live && <Box as="span" aria-hidden="true" w="8px" h="8px" borderRadius="50%" bg={ts.pri} flex="none"/>}
            {Icon && <Icon size={12} aria-hidden="true"/>}
            {children}
        </Box>
    );
}

const STATUS_TONES: Partial<Record<RowStatus["key"] | PagePill["key"], PillTone>> = {
    settle: "warn", ended: "warn", early: "warn", failed: "alert", executed: "ok", rejected: "bad",
};

/** A proposal's status, and that it is an expedited one. */
export function StatusPills({status, expedited}: { status: Pick<RowStatus | PagePill, "key" | "label">; expedited: boolean }) {
    return (
        <>
            <DaoPill tone={STATUS_TONES[status.key]} live={status.key === "voting"} data-testid="proposal-status">{status.label}</DaoPill>
            {expedited && <DaoPill>Expedited</DaoPill>}
        </>
    );
}

const textAction = {
    display: "inline-flex",
    alignItems: "center",
    gap: "6px",
    minH: {base: "44px", md: "28px"},
    fontSize: "14px",
    fontWeight: 600,
    color: ts.pri,
    textDecoration: "none",
    cursor: "pointer",
    _hover: {opacity: 0.85},
} as const;

/** A quiet button in the primary, drawn as a link ("See all rules", "Connect"). */
export function TextButton(props: HTMLChakraProps<"button">) {
    return <chakra.button type="button" font="inherit" {...textAction} p="0" border="0" bg="transparent" {...props}/>;
}

/** A link in the primary ("See activity"). */
export function TextLink(props: HTMLChakraProps<"a"> & { href: string }) {
    return <TsLink {...textAction} {...props}/>;
}

interface DaoCardProps extends Omit<BoxProps, "title"> {
    title: string;
    /** Beside the title: a total, a pill, a link. */
    aside?: React.ReactNode;
    featured?: boolean;
}

/** A card of the DAO page: its heading with something beside it, then the content. */
export function DaoCard({title, aside, featured, children, ...props}: DaoCardProps) {
    const titleId = useId();
    const Card = featured ? TsFeaturedCard : TsCard;

    return (
        <Card as="section" aria-labelledby={titleId} p={{base: "16px", md: "24px"}} display="flex" flexDirection="column" gap="12px" minW="0" {...props}>
            <Flex wrap="wrap" justify="space-between" align="center" gap="8px 16px">
                <chakra.h3 id={titleId} m="0" fontSize="18px" lineHeight="1.3" fontWeight={700}>{title}</chakra.h3>
                {aside}
            </Flex>
            {children}
        </Card>
    );
}

export interface DaoRow {
    id: string;
    label: React.ReactNode;
    value: React.ReactNode;
    /** A quiet line under the value. */
    sub?: React.ReactNode;
}

/** Label and value rows, separated by hairlines. */
export function DaoRows({rows}: { rows: DaoRow[] }) {
    return (
        <chakra.dl m="0" fontVariantNumeric="tabular-nums" css={{"& > * + *": {borderTop: `1px solid ${ts.border}`}}}>
            {rows.map((row) => (
                <chakra.div key={row.id} data-testid={`dao-row-${row.id}`} display="grid" gridTemplateColumns="auto auto" gap="4px 16px" py="9px" fontSize="14px">
                    <chakra.dt color={ts.muted} minW="0">{row.label}</chakra.dt>
                    <chakra.dd m="0" justifySelf="end" textAlign="right" fontWeight={600} overflowWrap="anywhere">
                        {row.value}
                        {row.sub && <Muted display="block" fontWeight={400}>{row.sub}</Muted>}
                    </chakra.dd>
                </chakra.div>
            ))}
        </chakra.dl>
    );
}

/** A small muted line. */
export const Muted = (props: HTMLChakraProps<"span">) => <chakra.span fontSize="13px" color={ts.muted} {...props}/>;

/** What people wrote themselves, as plain text; a web address in it opens in a new tab. */
export const OwnWords = ({text, ...props}: HTMLChakraProps<"p"> & { text: string }) => (
    <chakra.p m="0" whiteSpace="pre-line" overflowWrap="anywhere" {...props}>
        {linkify(text).map((segment, i) => (segment.kind === "link"
            ? <chakra.a key={i} href={segment.href} target="_blank" rel="noopener noreferrer nofollow" color={ts.pri}>{segment.text}</chakra.a>
            : segment.text))}
    </chakra.p>
);

/** The big number of a card. */
export const BigValue = (props: HTMLChakraProps<"span">) => (
    <chakra.span fontSize="30px" lineHeight="1.2" fontWeight={800} fontVariantNumeric="tabular-nums" overflowWrap="anywhere" {...props}/>
);

/** A labelled number in a recessed tile. */
export function StatTile({id, label, shortLabel, children, sub}: { id: string; label: string; shortLabel?: string; children: React.ReactNode; sub?: string }) {
    return (
        <TsInset data-testid={`dao-stat-${id}`} px="16px" py="14px" display="flex" flexDirection="column" gap="6px" minW="0">
            <chakra.span {...tsLabel} lineHeight="1.4">
                {shortLabel ? <ByWidth phone={shortLabel} desktop={label}/> : label}
            </chakra.span>
            <chakra.span fontSize="20px" lineHeight="1.3" fontWeight={600} fontVariantNumeric="tabular-nums" overflowWrap="anywhere">{children}</chakra.span>
            {sub && <Muted>{sub}</Muted>}
        </TsInset>
    );
}

/** Two spellings of one text: the short one on a phone. */
export function ByWidth({phone, desktop}: { phone: string; desktop: string }) {
    return (
        <>
            <chakra.span hideFrom="md">{phone}</chakra.span>
            <chakra.span hideBelow="md">{desktop}</chakra.span>
        </>
    );
}

/** Something could not be read: what, and Retry. Never drawn as "nothing there". */
export function Unread({what, verb = "load", onRetry}: { what: string; verb?: "load" | "check"; onRetry: () => void }) {
    return (
        <TsNotice tone="warning">
            <Flex wrap="wrap" align="center" justify="space-between" gap="12px">
                <span>{`Couldn't ${verb} ${what}.`}</span>
                <TsButton variant="ghost" onClick={onRetry} borderRadius="12px">
                    <LuRotateCw size={16} aria-hidden="true"/>
                    Retry
                </TsButton>
            </Flex>
        </TsNotice>
    );
}

/** The mark of a SubDAO. */
export function SubDaoIcon() {
    return (
        <TsInset as="span" aria-hidden="true" w="40px" h="40px" display="flex" alignItems="center" justifyContent="center" flex="none">
            <LuNetwork size={18}/>
        </TsInset>
    );
}
