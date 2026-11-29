'use client';

import {type ComponentProps, type ReactNode} from 'react';
import {chakra, Flex} from '@chakra-ui/react';
import {InfoTip} from '../info-tip';

// Small form parts of the Create-DAO flow, drawn in the host app's colours (the `app` palette).

/**
 * A labelled field. `tip` is an ⓘ toggletip next to the label: it sits outside the `<label>`, so the label still
 * names the input alone and a click on the tip never focuses it.
 */
export const Field = ({label, hint, tip, error, children}: {label: string; hint?: ReactNode; tip?: ReactNode; error?: string; children: ReactNode}) => (
    <chakra.div position="relative" minW="0">
        <chakra.label display="flex" flexDirection="column" gap="6px" fontSize="14px" fontWeight="600" minW="0">
            <chakra.span pe={tip ? '28px' : undefined}>{label}</chakra.span>
            {children}
            {error
                ? <chakra.span fontSize="12px" fontWeight="400" color="hg.danger" role="alert">{error}</chakra.span>
                : hint && <chakra.span fontSize="12px" fontWeight="400" color="hg.text.faint">{hint}</chakra.span>}
        </chakra.label>
        {tip && <chakra.span position="absolute" top="-1px" right="0"><InfoTip label={`About ${label}`}>{tip}</InfoTip></chakra.span>}
    </chakra.div>
);

const inputProps = {
    bg: 'hg.inset',
    borderWidth: '1px',
    borderColor: 'hg.hairline',
    borderRadius: 'hg.md',
    color: 'fg',
    px: '12px',
    fontSize: '15px',
    fontWeight: '500',
    minW: '0',
    outline: 'none',
    _focusVisible: {borderColor: 'app.border'},
    _disabled: {opacity: 0.6},
} as const;

export const TextInput = (props: ComponentProps<typeof chakra.input>) => (
    <chakra.input h="44px" {...inputProps} {...props} />
);

export const TextArea = (props: ComponentProps<typeof chakra.textarea>) => (
    <chakra.textarea py="10px" lineHeight="1.5" resize="vertical" {...inputProps} {...props} />
);

export const Select = (props: ComponentProps<typeof chakra.select>) => (
    <chakra.select h="44px" {...inputProps} {...props} />
);

/** A radio or checkbox drawn as a card; the native input stays in the tab order. */
export const Choice = ({
    type, name, checked, disabled, onChange, title, badge, tip, tipLabel, children, testId,
}: {
    type: 'radio' | 'checkbox';
    name?: string;
    checked: boolean;
    disabled?: boolean;
    onChange: (checked: boolean) => void;
    title: ReactNode;
    badge?: ReactNode;
    /** An ⓘ toggletip in the card's top-right corner, outside the `<label>` so it never toggles the input. */
    tip?: ReactNode;
    /** The tip button's accessible name (default "About <title>" when the title is text). */
    tipLabel?: string;
    children?: ReactNode;
    testId?: string;
}) => (
    <chakra.div position="relative" minW="0">
        <chakra.label
            display="flex"
            gap="12px"
            alignItems="flex-start"
            p="14px 16px"
            pe={tip ? '44px' : '16px'}
            borderRadius="hg.md"
            borderWidth="1px"
            borderColor={checked ? 'app.border' : 'hg.hairline'}
            bg={checked ? 'app.subtle' : 'hg.card'}
            opacity={disabled ? 0.6 : 1}
            cursor={disabled ? 'not-allowed' : 'pointer'}
            data-testid={testId}
            data-checked={checked ? '' : undefined}
        >
            <chakra.input
                type={type}
                name={name}
                checked={checked}
                disabled={disabled}
                onChange={(e) => onChange(e.target.checked)}
                accentColor="var(--chakra-colors-app-solid)"
                mt="3px"
                flex="none"
            />
            <Flex direction="column" gap="3px" flex="1" minW="0">
                <Flex justify="space-between" gap="12px" wrap="wrap">
                    <chakra.strong fontSize="15px">{title}</chakra.strong>
                    {badge && <chakra.span fontSize="13px" color="fg.muted">{badge}</chakra.span>}
                </Flex>
                {children && <chakra.span fontSize="13px" lineHeight="1.5" color="fg.muted">{children}</chakra.span>}
            </Flex>
        </chakra.label>
        {tip && (
            <chakra.span position="absolute" top="12px" right="12px">
                <InfoTip label={tipLabel ?? (typeof title === 'string' ? `About ${title}` : 'More about this')} testId={testId ? `${testId}-tip` : undefined}>{tip}</InfoTip>
            </chakra.span>
        )}
    </chakra.div>
);


export const ChoiceNote = ({tone = 'muted', children}: {tone?: 'muted' | 'warning'; children: ReactNode}) => (
    <chakra.span fontSize="12px" color={tone === 'warning' ? 'hg.warning' : 'fg.muted'}>{children}</chakra.span>
);
