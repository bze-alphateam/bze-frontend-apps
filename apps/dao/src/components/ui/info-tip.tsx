'use client';

import {useEffect, useRef, useState, type MouseEvent} from 'react';
import {chakra, Flex} from '@chakra-ui/react';
import {LuInfo} from 'react-icons/lu';
import {Tooltip} from '@bze/bze-ui-kit';

/**
 * A small info icon button whose details, one short line each, sit in a tooltip: it opens on hover, keyboard
 * focus, Enter and a tap (phones have no hover), and closes on Escape or a tap elsewhere. The same behaviour as
 * ui-kit's `VerifiedBadge`. Keep it outside a `<label>`, or a press would also reach the label's control.
 */
export const InfoTip = ({label, lines, testId}: {label: string; lines: string[]; testId: string}) => {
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

    const press = (e: MouseEvent) => {
        const by = pointer.current;
        pointer.current = '';
        if (by === 'touch' || by === 'pen') setOpen((o) => !o);
        // Enter / Space (a click with no pointer behind it) only opens: focus may have opened it already
        else if (e.detail === 0) setOpen(true);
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
                <Flex direction="column" gap="2px" data-testid={`${testId}-tip`}>
                    {lines.map((line) => <chakra.span key={line}>{line}</chakra.span>)}
                </Flex>
            }
        >
            <chakra.button
                ref={root}
                type="button"
                aria-label={label}
                aria-expanded={open}
                onPointerDown={(e) => { pointer.current = e.pointerType; }}
                onClick={press}
                display="inline-flex"
                alignItems="center"
                justifyContent="center"
                flex="none"
                boxSize="28px"
                borderRadius="999px"
                color="fg.muted"
                cursor="help"
                _hover={{color: 'fg'}}
                _focusVisible={{outline: '2px solid', outlineColor: 'app.focusRing', outlineOffset: '2px'}}
                data-testid={testId}
            >
                <LuInfo size={16} aria-hidden />
            </chakra.button>
        </Tooltip>
    );
};
