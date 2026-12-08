'use client';

import {useEffect, useRef, useState, type MouseEvent} from 'react';
import {chakra, Flex} from '@chakra-ui/react';
import {LuBadgeCheck, LuCheck} from 'react-icons/lu';
import {Tooltip} from './tooltip';

/** The question the badge's explanation answers (the heading of the tip and of the assets page note). */
export const VERIFIED_TITLE = 'What does Verified mean?';

/** What "Verified" means, and what it does not: shown by the badge and on the assets page. */
export const VERIFIED_EXPLANATION =
    "The token's minting power has been permanently given up and its team is active in the BZE community. " +
    'It is not an endorsement or investment advice. Always do your own research.';

export interface VerifiedBadgeProps {
    /** `pill`: the "✓ Verified" pill (default). `icon`: a compact check mark next to a name. */
    variant?: 'pill' | 'icon';
    /**
     * Explain the badge on hover, and on tap or Enter. Default true. Turn it off where the badge sits inside a link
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

/**
 * The "Verified" mark of a coin or market. By default it explains itself: a tooltip on hover, toggled by a tap or by
 * Enter (phones have no hover), closed by Escape or a tap elsewhere. Its clicks never reach the row it sits in.
 */
export const VerifiedBadge = ({variant = 'pill', info = true, iconSize = 14, testId}: VerifiedBadgeProps) => {
    const [open, setOpen] = useState(false);
    const root = useRef<HTMLButtonElement>(null);
    // how the last press started: a mouse click leaves the tip to hover, any other press toggles it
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
        e.preventDefault();
        e.stopPropagation();
        if (pointer.current !== 'mouse') setOpen((o) => !o);
        pointer.current = '';
    };

    return (
        <Tooltip
            open={open}
            onOpenChange={(e) => setOpen(e.open)}
            closeOnClick={false}
            closeOnPointerDown={false}
            openDelay={150}
            closeDelay={100}
            showArrow
            positioning={{placement: 'top'}}
            contentProps={{maxW: '280px', px: '12px', py: '10px', fontSize: '13px', lineHeight: '1.5', textAlign: 'start'}}
            content={
                <Flex direction="column" gap="4px" data-testid={testId ? `${testId}-tip` : undefined}>
                    <chakra.strong>{VERIFIED_TITLE}</chakra.strong>
                    <chakra.span>{VERIFIED_EXPLANATION}</chakra.span>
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
                _focusVisible={{outline: '2px solid', outlineColor: 'app.border', outlineOffset: '1px'}}
                {...css}
                data-testid={testId}
            >
                {content}
            </chakra.button>
        </Tooltip>
    );
};
