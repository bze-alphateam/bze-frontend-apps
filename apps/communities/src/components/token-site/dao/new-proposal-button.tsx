'use client';

import React from "react";
import type {HTMLChakraProps} from "@chakra-ui/react";
import {LuPlus} from "react-icons/lu";

import {tokenDaoPath} from "@/lib/token-activity/routes";
import {EMPTY_START} from "@/lib/token-site/propose-start";

import {type TsButtonVariant, TsLinkButton} from "../kit";

interface NewProposalButtonProps extends Omit<HTMLChakraProps<"a">, "href"> {
    denom: string;
    /** The SubDAO the proposal is for; undefined for the token's own DAO. */
    dao: string | undefined;
    /** What it starts with (`lib/token-site/propose-start`); an empty proposal when absent. */
    start?: string;
    variant?: TsButtonVariant;
}

/** The way to a new proposal of a DAO. */
export function NewProposalButton({denom, dao, start = EMPTY_START, variant = "ghost", children = "New proposal", ...props}: NewProposalButtonProps) {
    return (
        <TsLinkButton variant={variant} href={tokenDaoPath(denom, {dao, propose: start})} {...props}>
            <LuPlus size={16} aria-hidden="true"/>
            {children}
        </TsLinkButton>
    );
}
