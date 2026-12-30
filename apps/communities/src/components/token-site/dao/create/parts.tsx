'use client';

import React from "react";
import {Box, type BoxProps, chakra, Flex} from "@chakra-ui/react";
import {LuCheck} from "react-icons/lu";
import type {Asset} from "@bze/bze-ui-kit";

import {tokenPagePath} from "@/hooks/useNavigation";

import {InnerHero} from "../../activity/inner-site";
import {TsCard, TsFeaturedCard, ts, tsMix} from "../../kit";
import {Muted} from "../bits";

/** The page's top: the way back to the token and what the page is for. */
export const CreateHero = ({asset, title = `Create a DAO for ${asset.ticker}`}: { asset: Asset; title?: string }) => (
    <InnerHero
        back={{href: tokenPagePath(asset.denom), label: asset.name}}
        eyebrow="DAO"
        titleId="create-dao-title"
        title={(
            <chakra.h1 id="create-dao-title" m="0" fontSize={{base: "32px", md: "44px"}} lineHeight="1.08" letterSpacing="-0.03em" fontWeight={800} overflowWrap="anywhere">
                {title}
            </chakra.h1>
        )}
        pt={{base: "16px", md: "32px"}}
        pb={{base: "20px", md: "28px"}}
    />
);

interface StateCardProps extends Omit<BoxProps, "title"> {
    title: string;
    text: React.ReactNode;
    /** It is finished: the featured card with a check. */
    done?: boolean;
}

/** One thing to say, and what to do about it (`children`). */
export function StateCard({title, text, done, children, ...props}: StateCardProps) {
    const Card = done ? TsFeaturedCard : TsCard;
    return (
        <Card p={{base: "16px", md: "24px"}} maxW="640px" display="flex" flexDirection="column" gap="12px" {...props}>
            {done && <Box as="span" color="hg.success.text" aria-hidden="true"><LuCheck size={32}/></Box>}
            <chakra.h2 m="0" fontSize={done ? "22px" : "18px"} lineHeight="1.3" fontWeight={700} overflowWrap="anywhere">{title}</chakra.h2>
            <chakra.p m="0" color={ts.muted} overflowWrap="anywhere">{text}</chakra.p>
            {children && <Flex wrap="wrap" gap="12px">{children}</Flex>}
        </Card>
    );
}

interface TwoSignaturesProps {
    ticker: string;
    /** What creating the DAO costs. */
    fee: string;
    current: 1 | 2;
}

/** The two transactions that give a token its DAO, and which one is next. */
export function TwoSignatures({ticker, fee, current}: TwoSignaturesProps) {
    const steps = [
        {title: "Create the DAO", sub: fee},
        {title: `Make it ${ticker}'s admin`, sub: `Then it shows on ${ticker}'s page`},
    ];
    return (
        <chakra.ol listStyleType="none" m="0" p="0" display="flex" flexDirection="column" gap="14px">
            {steps.map(({title, sub}, i) => {
                const done = i + 1 < current;
                const isCurrent = i + 1 === current;
                return (
                    <chakra.li key={title} display="flex" gap="14px" alignItems="flex-start" aria-current={isCurrent ? "step" : undefined}>
                        <Flex
                            as="span"
                            w="28px"
                            h="28px"
                            flex="none"
                            align="center"
                            justify="center"
                            borderRadius="50%"
                            borderWidth="1px"
                            borderStyle="solid"
                            borderColor={done ? "hg.success" : isCurrent ? ts.pri : ts.borderStrong}
                            color={done ? "hg.success.text" : ts.fg}
                            fontSize="13px"
                            fontWeight={700}
                        >
                            {done ? <LuCheck size={14} aria-label="Done"/> : i + 1}
                        </Flex>
                        <chakra.span minW="0" overflowWrap="anywhere">
                            <chakra.strong>{title}</chakra.strong>
                            <Muted display="block">{sub}</Muted>
                        </chakra.span>
                    </chakra.li>
                );
            })}
        </chakra.ol>
    );
}

interface ChoiceProps {
    type: "radio" | "checkbox";
    name?: string;
    title: string;
    sub: string;
    /** At the end of the title's line. */
    badge?: string;
    checked: boolean;
    disabled?: boolean;
    onChange: (checked: boolean) => void;
}

/** One of the choices of a step, as a card to tick. */
export const Choice = ({type, name, title, sub, badge, checked, disabled, onChange}: ChoiceProps) => (
    <chakra.label
        display="flex"
        gap="12px"
        alignItems="flex-start"
        minW="0"
        px="16px"
        py="14px"
        borderRadius="12px"
        borderWidth="1px"
        borderStyle="solid"
        borderColor={checked ? ts.pri : ts.borderStrong}
        bg={checked ? tsMix(ts.pri, 8, ts.card) : "transparent"}
        opacity={disabled ? 0.6 : 1}
        cursor={disabled ? "not-allowed" : "pointer"}
        _focusWithin={{outline: `2px solid ${ts.pri}`, outlineOffset: "2px"}}
    >
        <chakra.input
            type={type}
            name={name}
            checked={checked}
            disabled={disabled}
            onChange={(event) => onChange(event.target.checked)}
            w="18px"
            h="18px"
            m="2px 0 0"
            flex="none"
            accentColor={ts.pri}
        />
        <chakra.span display="flex" flexDirection="column" gap="2px" flex="1" minW="0">
            <chakra.span display="flex" flexWrap="wrap" justifyContent="space-between" gap="4px 10px" fontWeight={700}>
                {title}
                {badge && <Muted fontWeight={600}>{badge}</Muted>}
            </chakra.span>
            <Muted>{sub}</Muted>
        </chakra.span>
    </chakra.label>
);
