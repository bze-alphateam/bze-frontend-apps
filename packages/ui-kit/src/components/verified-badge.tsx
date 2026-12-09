'use client';

import {useEffect, useRef, useState, type MouseEvent} from 'react';
import {chakra, Flex} from '@chakra-ui/react';
import {LuBadgeCheck, LuCheck} from 'react-icons/lu';
import {Tooltip} from './tooltip';
import {ASSET_TYPE_IBC, ASSET_TYPE_LP, ASSET_TYPE_NATIVE} from '../constants/assets';
import type {Asset} from '../types/asset';

/** The question the badge's explanation answers (the heading of the tip and of the assets page note). */
export const VERIFIED_TITLE = 'What does Verified mean?';

/** What Verified is not: closes every explanation. */
export const VERIFIED_DISCLAIMER = 'It is not an endorsement or investment advice. Always do your own research.';

/** Every reason a coin is verified, in one paragraph: the assets page note. */
export const VERIFIED_SUMMARY =
    'Verified marks BZE itself, coins bridged over the official IBC channels listed in the Cosmos chain registry, ' +
    'shares of BZE DEX pools, and community tokens whose minting power has been permanently given up and whose team ' +
    'is active in the BZE community. ' + VERIFIED_DISCLAIMER;

/** The asset fields the explanation reads. */
export type VerifiedAsset = Pick<Asset, 'type'> & {scan?: {counterparty?: {prettyName?: string}}};

/**
 * Why this coin carries the badge. Scan and the fallback list verify BZE, canonical IBC coins and LP shares by
 * themselves; only factory (community) tokens are verified by hand, on the minting and community rule.
 */
export const verifiedReason = (asset: VerifiedAsset): string => {
    switch (asset.type) {
        case ASSET_TYPE_NATIVE:
            return "This is the BeeZee chain's own coin.";
        case ASSET_TYPE_IBC: {
            const from = asset.scan?.counterparty?.prettyName;
            return `Bridged${from ? ` from ${from}` : ''} over the official IBC channel listed in the Cosmos chain registry.`;
        }
        case ASSET_TYPE_LP:
            return 'Shares of a liquidity pool on the BZE DEX.';
        default:
            return "The token's minting power has been permanently given up and its team is active in the BZE community.";
    }
};

export interface VerifiedBadgeProps {
    /** The verified coin: its type picks the explanation. Without it, the tip gives every reason (`VERIFIED_SUMMARY`). */
    asset?: VerifiedAsset;
    /** `pill`: the "✓ Verified" pill (default). `icon`: a compact check mark next to a name. */
    variant?: 'pill' | 'icon';
    /**
     * Explain the badge on hover, focus, tap or Enter. Default true. Turn it off where the badge sits inside a link
     * or a button (a list row that opens a page): an interactive badge cannot nest there.
     */
    info?: boolean;
    /** The check mark's size in the `icon` variant. Default 14. */
    iconSize?: number;
    testId?: string;
}

// The pill as the DEX first drew it: app accent text on the app's subtle tint, so it fits every app.
const pillCss = {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '4px',
    fontSize: '11px',
    fontWeight: '600',
    lineHeight: '1.4',
    px: '8px',
    py: '2px',
    borderRadius: 'full',
    color: 'hg.link',
    bg: 'app.subtle',
    borderWidth: '1px',
    borderColor: 'app.border',
} as const;

const iconCss = {
    display: 'inline-flex',
    alignItems: 'center',
    flex: 'none',
    color: 'hg.link',
} as const;

// Clicks and taps inside the tip stay there: React passes a portal's events up to the row the badge sits in.
const keep = (e: MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
};

/**
 * The "Verified" mark of a coin or market. By default it explains itself: a tooltip on hover and focus, opened by
 * Enter, toggled by a tap (phones have no hover), closed by Escape or a tap elsewhere. Its clicks never reach the
 * row it sits in.
 */
export const VerifiedBadge = ({asset, variant = 'pill', info = true, iconSize = 14, testId}: VerifiedBadgeProps) => {
    const [open, setOpen] = useState(false);
    const root = useRef<HTMLButtonElement>(null);
    // how the last press started: a tap toggles the tip; a mouse leaves it to hover
    const pointer = useRef('');

    useEffect(() => {
        if (!open) return;
        const away = (e: Event) => {
            if (root.current && !root.current.contains(e.target as Node)) setOpen(false);
        };
        document.addEventListener('pointerdown', away);
        return () => document.removeEventListener('pointerdown', away);
    }, [open]);

    const content = variant === 'pill'
        ? <><LuCheck size={10} strokeWidth={3} aria-hidden="true"/>Verified</>
        : <LuBadgeCheck size={iconSize} aria-hidden="true"/>;
    const css = variant === 'pill' ? pillCss : iconCss;

    if (!info) {
        return variant === 'pill'
            ? <chakra.span {...css} data-testid={testId}>{content}</chakra.span>
            : <chakra.span {...css} role="img" aria-label="Verified" data-testid={testId}>{content}</chakra.span>;
    }

    const press = (e: MouseEvent) => {
        // the badge sits in clickable rows (the assets list expands on click): keep the click here
        keep(e);
        const by = pointer.current;
        pointer.current = '';
        if (by === 'touch' || by === 'pen') setOpen((o) => !o);
        // Enter / Space (a click with no pointer behind it) only opens: focus may have opened it already
        else if (e.detail === 0) setOpen(true);
        // a mouse click: hover already shows it
    };

    return (
        <Tooltip
            open={open}
            onOpenChange={(e) => setOpen(e.open)}
            closeOnClick={false}
            closeOnPointerDown={false}
            interactive
            openDelay={150}
            closeDelay={100}
            showArrow
            positioning={{placement: 'top'}}
            contentProps={{maxW: '280px', px: '12px', py: '10px', fontSize: '13px', lineHeight: '1.5', textAlign: 'start'}}
            content={
                <Flex direction="column" gap="4px" onClick={keep} data-testid={testId ? `${testId}-tip` : undefined}>
                    <chakra.strong>{VERIFIED_TITLE}</chakra.strong>
                    <chakra.span>{asset ? `${verifiedReason(asset)} ${VERIFIED_DISCLAIMER}` : VERIFIED_SUMMARY}</chakra.span>
                </Flex>
            }
        >
            <chakra.button
                ref={root}
                type="button"
                aria-label="Verified"
                aria-expanded={open}
                onPointerDown={(e) => { pointer.current = e.pointerType; }}
                onClick={press}
                cursor="help"
                _focusVisible={{outline: '2px solid', outlineColor: 'app.focusRing', outlineOffset: '2px'}}
                {...css}
                data-testid={testId}
            >
                {content}
            </chakra.button>
        </Tooltip>
    );
};
