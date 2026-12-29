'use client';

import React from "react";
import {chakra, Flex} from "@chakra-ui/react";
import {type DaoCoin, treasuryView, useAssets} from "@bze/bze-ui-kit";

import {BrandedTokenLogo} from "@/components/branded-token-logo";
import {useCoinFormat} from "@/hooks/token-site/useCoinFormat";

import {ts} from "../kit";
import {DaoCard, type DaoRow, DaoRows, Muted, Unread} from "./bits";
import type {DaoPageModel} from "./types";

/** Turns balances into ui-kit's treasury rows and total, with the app's tickers, logos and prices. */
export function useTreasuryView() {
    const coins = useCoinFormat();
    const {getAsset} = useAssets();

    return (balances: readonly DaoCoin[]) =>
        treasuryView(balances, {ticker: coins.ticker, amount: coins.amountOf, usdValue: coins.usdValue, logo: (denom) => getAsset(denom)?.logo});
}

interface TreasuryCardProps {
    model: DaoPageModel;
    title: string;
    /** A phone leaves out the note about tokens without a price. */
    shortOnPhone?: boolean;
    children?: React.ReactNode;
}

/** What the DAO's account holds: the total beside the title, one row per token, then `children`. */
export function TreasuryCard({model, title, shortOnPhone, children}: TreasuryCardProps) {
    const viewOf = useTreasuryView();
    const {treasury} = model.view;
    if (!treasury.ok) {
        return <DaoCard title={title}><Unread what="the treasury" onRetry={model.reload}/></DaoCard>;
    }

    const {rows, total, partial} = viewOf(treasury.value);
    return (
        <DaoCard title={title} aside={total && <chakra.strong fontVariantNumeric="tabular-nums">{total}</chakra.strong>}>
            {rows.length === 0 ? <chakra.span color={ts.muted}>Empty</chakra.span> : (
                <DaoRows rows={rows.map((row): DaoRow => ({
                    id: row.denom,
                    label: (
                        <Flex align="center" gap="10px" color={ts.fg} fontWeight={600} overflowWrap="anywhere">
                            <BrandedTokenLogo src={row.logo} ticker={row.ticker} size={28} fill={ts.pri} ink={ts.onPri}/>
                            {row.ticker}
                        </Flex>
                    ),
                    value: row.amount,
                    sub: row.usd || undefined,
                }))}/>
            )}
            {total && partial && <Muted display={shortOnPhone ? {base: "none", md: "inline"} : undefined}>Tokens without a price are not in the total.</Muted>}
            {children}
        </DaoCard>
    );
}
