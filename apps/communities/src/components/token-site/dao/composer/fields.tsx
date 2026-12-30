'use client';

import React, {useId} from "react";
import {Box, chakra, Flex, type HTMLChakraProps} from "@chakra-ui/react";
import {LuChevronDown} from "react-icons/lu";

import {TsInset, TsNotice, ts} from "../../kit";
import {Muted} from "../bits";
import {Tip} from "./kit-colors";

// The fields of the composer and of its actions' forms: the label above, the box, then a quiet line.

const box = {
    w: "100%",
    minW: "0",
    minH: "48px",
    px: "14px",
    font: "inherit",
    fontSize: "15px",
    color: ts.fg,
    bg: ts.inset,
    borderWidth: "1px",
    borderStyle: "solid",
    borderColor: ts.borderStrong,
    borderRadius: "12px",
    outline: "none",
    _focusVisible: {borderColor: ts.pri, boxShadow: `0 0 0 1px ${ts.pri}`},
    _placeholder: {color: ts.muted},
    _invalid: {borderColor: ts.danger},
} as const;

export const monoText = {fontFamily: "'JetBrains Mono', monospace", fontSize: "14px"} as const;

interface FrameProps {
    label: string;
    /** Beside the label, behind an info button. */
    tip?: string;
    /** Under the box. */
    hint?: React.ReactNode;
    /** The hint says the text is too long. */
    over?: boolean;
}

type Own<T> = FrameProps & Omit<T, "size">;

function Frame({id, label, tip, hint, over, children}: FrameProps & { id: string; children: React.ReactNode }) {
    return (
        <Flex direction="column" gap="6px" minW="0" w="100%">
            <Flex align="center" gap="4px" minH="24px">
                <chakra.label htmlFor={id} fontSize="14px" fontWeight={600}>{label}</chakra.label>
                {tip && <Tip label={`About ${label}`}>{tip}</Tip>}
            </Flex>
            {children}
            {hint && <Muted id={`${id}-hint`} color={over ? ts.danger : ts.muted} overflowWrap="anywhere">{hint}</Muted>}
        </Flex>
    );
}

/** One line of text, with an optional unit at its end. */
export function TextField({label, tip, hint, over, suffix, ...props}: Own<HTMLChakraProps<"input">> & { suffix?: string }) {
    const id = useId();
    return (
        <Frame {...{id, label, tip, hint, over}}>
            <Box position="relative" w="100%">
                <chakra.input
                    id={id}
                    aria-invalid={over || undefined}
                    aria-describedby={hint ? `${id}-hint` : undefined}
                    autoComplete="off"
                    {...box}
                    pr={suffix ? `${Math.min(suffix.length, 14) * 8 + 26}px` : "14px"}
                    {...props}
                />
                {suffix && <Muted position="absolute" right="14px" top="50%" transform="translateY(-50%)" fontSize="14px" pointerEvents="none">{suffix}</Muted>}
            </Box>
        </Frame>
    );
}

/** An account's address, or the name of a DAO. */
export const AddressField = (props: React.ComponentProps<typeof TextField>) => (
    <TextField placeholder="bze1…" autoCapitalize="none" spellCheck={false} {...monoText} {...props}/>
);

/** Several lines of text. */
export function AreaField({label, tip, hint, over, ...props}: Own<HTMLChakraProps<"textarea">>) {
    const id = useId();
    return (
        <Frame {...{id, label, tip, hint, over}}>
            <chakra.textarea
                id={id}
                aria-invalid={over || undefined}
                aria-describedby={hint ? `${id}-hint` : undefined}
                {...box}
                py="12px"
                lineHeight="1.5"
                resize="vertical"
                {...props}
            />
        </Frame>
    );
}

interface SelectFieldProps extends FrameProps {
    value: string;
    options: { value: string; label: string }[];
    onChange: (value: string) => void;
    disabled?: boolean;
}

/** One of a few. */
export function SelectField({label, tip, hint, value, options, onChange, disabled}: SelectFieldProps) {
    const id = useId();
    return (
        <Frame {...{id, label, tip, hint}}>
            <Box position="relative" w="100%">
                <chakra.select
                    id={id}
                    value={value}
                    disabled={disabled}
                    onChange={(event) => onChange(event.target.value)}
                    {...box}
                    pr="40px"
                    appearance="none"
                    textOverflow="ellipsis"
                    cursor="pointer"
                    css={{"& option": {backgroundColor: ts.bg, color: ts.fg}}}
                >
                    {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                </chakra.select>
                <Box as="span" aria-hidden="true" position="absolute" right="14px" top="50%" transform="translateY(-50%)" color={ts.muted} pointerEvents="none">
                    <LuChevronDown size={16}/>
                </Box>
            </Box>
        </Frame>
    );
}

/** A recessed block of a form: what the action comes to. */
export const Facts = (props: React.ComponentProps<typeof TsInset>) => (
    <TsInset display="flex" flexDirection="column" gap="8px" px="16px" py="14px" fontSize="14px" {...props}/>
);

/** A label and its value in `Facts`. */
export const Fact = ({label, children}: { label: string; children: React.ReactNode }) => (
    <Flex justify="space-between" gap="16px">
        <chakra.span color={ts.muted}>{label}</chakra.span>
        <chakra.strong minW="0" textAlign="right" fontVariantNumeric="tabular-nums" overflowWrap="anywhere">{children}</chakra.strong>
    </Flex>
);

/** What to know before an action is sent; none of it stops the action. */
export const Warnings = ({texts, ...props}: { texts: readonly string[] } & Omit<React.ComponentProps<typeof TsNotice>, "tone" | "children">) =>
    texts.map((text) => <TsNotice key={text} tone="warning" data-testid="action-warning" overflowWrap="anywhere" {...props}>{text}</TsNotice>);

/** The first problem of a form. */
export const Problem = ({children}: { children: string | undefined }) => (
    children ? <chakra.p role="alert" m="0" fontSize="14px" color={ts.danger} overflowWrap="anywhere">{children}</chakra.p> : null
);
