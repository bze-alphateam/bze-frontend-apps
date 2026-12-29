'use client';

import {useEffect, useId, useRef, useState, type MouseEvent, type ReactNode} from 'react';
import {chakra} from '@chakra-ui/react';
import {LuInfo} from 'react-icons/lu';

export interface InfoTipProps {
    /** The button's accessible name, e.g. "About the quorum". */
    label: string;
    /** What the tip says: one or two short sentences. */
    children: ReactNode;
    /** Where the tip sits: `end` (default) lines up with the button's end and grows to the left, `start` grows to the right, `center` to both sides. */
    align?: 'start' | 'center' | 'end';
    testId?: string;
}

/**
 * A click / tap toggletip: an ⓘ button that shows a short explanation under it. It works on phones (no hover),
 * closes on a second click, on Escape and on a click anywhere else. Safe inside a `<label>`: its clicks never
 * reach the label's input.
 */
export const InfoTip = ({label, children, align = 'end', testId}: InfoTipProps) => {
    const [open, setOpen] = useState(false);
    const root = useRef<HTMLSpanElement>(null);
    const id = useId();

    useEffect(() => {
        if (!open) return;
        const away = (e: Event) => {
            if (root.current && !root.current.contains(e.target as Node)) setOpen(false);
        };
        const escape = (e: KeyboardEvent) => {
            if (e.key !== 'Escape') return;
            // marks the key as used: a dialog that looks at `defaultPrevented` stays open, any other closes with the tip
            e.preventDefault();
            setOpen(false);
        };
        document.addEventListener('pointerdown', away);
        document.addEventListener('keydown', escape, true);
        return () => {
            document.removeEventListener('pointerdown', away);
            document.removeEventListener('keydown', escape, true);
        };
    }, [open]);

    // Inside a <label>, a click would also toggle the label's checkbox or focus its input.
    const keep = (e: MouseEvent) => {
        e.preventDefault();
        e.stopPropagation();
    };

    return (
        <chakra.span ref={root} position="relative" display="inline-flex" verticalAlign="middle" data-testid={testId}>
            <chakra.button
                type="button"
                aria-label={label}
                aria-expanded={open}
                aria-controls={open ? id : undefined}
                onClick={(e) => { keep(e); setOpen((o) => !o); }}
                display="inline-flex"
                alignItems="center"
                justifyContent="center"
                w="22px"
                h="22px"
                borderRadius="full"
                color={open ? 'fg' : 'fg.muted'}
                cursor="pointer"
                _hover={{color: 'fg'}}
                _focusVisible={{outline: '2px solid', outlineColor: 'app.border'}}
                css={{'& svg': {width: '15px', height: '15px'}}}
            >
                <LuInfo aria-hidden/>
            </chakra.button>
            {open && (
                <chakra.span
                    id={id}
                    role="status"
                    onClick={keep}
                    position="absolute"
                    top="calc(100% + 6px)"
                    left={align === 'start' ? '0' : align === 'center' ? '50%' : undefined}
                    right={align === 'end' ? '0' : undefined}
                    transform={align === 'center' ? 'translateX(-50%)' : undefined}
                    data-align={align}
                    zIndex="popover"
                    w="max-content"
                    maxW="min(280px, 80vw)"
                    px="12px"
                    py="10px"
                    bg="hg.card"
                    borderWidth="1px"
                    borderColor="hg.hairline"
                    borderRadius="hg.md"
                    boxShadow="hg.popover"
                    fontSize="13px"
                    fontWeight="400"
                    lineHeight="1.5"
                    color="fg.muted"
                    textAlign="start"
                    whiteSpace="normal"
                    cursor="default"
                    data-testid={testId ? `${testId}-text` : undefined}
                >
                    {children}
                </chakra.span>
            )}
        </chakra.span>
    );
};
