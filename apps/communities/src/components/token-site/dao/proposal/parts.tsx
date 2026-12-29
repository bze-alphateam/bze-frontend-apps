'use client';

import React from "react";
import {truncateAddress} from "@bze/bze-ui-kit";

import {tokenHolderPath} from "@/lib/token-activity/routes";
import {textParts} from "@/lib/token-site/dao-proposal";

import {TsLink, ts} from "../../kit";
import {mono} from "../bits";

/** An account, linked to its page on the token's site. */
export const AccountLink = ({denom, address, name}: { denom: string; address: string; name?: string }) => (
    <TsLink href={tokenHolderPath(denom, address)} title={address} {...(name ? {} : mono)} color={ts.fg} textDecoration="none" _hover={{opacity: 0.85}}>
        {name ?? truncateAddress(address)}
    </TsLink>
);

/** A text that names accounts, each one linked. */
export const AccountText = ({denom, text}: { denom: string; text: string }) => (
    <>{textParts(text).map((part, i) => (typeof part === "string" ? part : <AccountLink key={i} denom={denom} address={part.address}/>))}</>
);
