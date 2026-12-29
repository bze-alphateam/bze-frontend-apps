'use client';

import React from "react";
import {Box, chakra, Flex, type FlexProps, Skeleton} from "@chakra-ui/react";
import {LuArrowLeft} from "react-icons/lu";
import {type Asset, DEFAULT_DENOM_BRANDING, isFactoryDenom, isIbcDenom, useAsset, useLiquidityPools} from "@bze/bze-ui-kit";

import {tokenPagePath} from "@/hooks/useNavigation";
import {useEarnOpportunities} from "@/hooks/token-site/useEarnOpportunities";
import {useTokenBrandKit} from "@/hooks/token-site/useTokenBrandKit";
import {useTokenDao} from "@/hooks/token-site/useTokenDao";
import {TokenFeeModeProvider} from "@/hooks/token-site/useTokenFeeMode";
import {TokenWalletProvider} from "@/hooks/token-site/useTokenWallet";
import {ACTIVITY_SECTION_ID} from "@/lib/token-activity";
import {siteSections} from "@/lib/token-site/sections";
import {isTradable} from "@/lib/token-site/swap";

import {TokenSiteTheme, TsLink, ts, tsContainer, tsEyebrow} from "../kit";
import {SiteFooter} from "../site-footer";
import {SiteFrame} from "../site-frame";
import {SiteHeader} from "../site-header";
import {TokenNotFound} from "../token-not-found";
import {WalletDrawer} from "../wallet";

/** Tokens with an Activity page: Token Factory tokens and IBC tokens. */
export const hasActivityPage = (denom: string) => isFactoryDenom(denom) || isIbcDenom(denom);

function Loading() {
    return (
        <Box {...tsContainer} py={{base: "72px", md: "120px"}} data-testid="token-site-loading">
            <Skeleton height="320px" borderRadius="16px"/>
        </Box>
    );
}

interface InnerHeroProps extends Omit<FlexProps, "title"> {
    /** The back link above the eyebrow. */
    back: { href: string; label: string };
    eyebrow: React.ReactNode;
    title: React.ReactNode;
    /** Tags beside the eyebrow (Live, Confirmed) or the title (Creator). */
    children?: React.ReactNode;
    titleId: string;
}

/** The inner pages' hero: a back link, the eyebrow in the primary, the page's title and lead. */
export function InnerHero({back, eyebrow, title, titleId, children, ...props}: InnerHeroProps) {
    return (
        <Flex as="section" aria-labelledby={titleId} direction="column" gap="12px" pt={{base: "24px", md: "40px"}} pb={{base: "24px", md: "36px"}} {...props}>
            <TsLink
                href={back.href}
                alignSelf="flex-start"
                display="inline-flex"
                alignItems="center"
                gap="6px"
                minH="32px"
                fontSize="14px"
                fontWeight={600}
                color={ts.muted}
                textDecoration="none"
                _hover={{opacity: 0.85}}
            >
                <LuArrowLeft size={14} aria-hidden="true"/>
                {back.label}
            </TsLink>
            <chakra.span {...tsEyebrow} color={ts.pri}>{eyebrow}</chakra.span>
            {title}
            {children}
        </Flex>
    );
}

/**
 * The frame of the token site's inner pages (Activity, holder, transaction, DAO): the token's brand
 * kit, its standalone header and footer and its wallet, with the glow at half the token page's
 * strength. `children` renders once the token is known; `current` is the header link of the page.
 */
export function InnerSite({denom, current = ACTIVITY_SECTION_ID, children}: { denom: string; current?: string; children: (asset: Asset) => React.ReactNode }) {
    const {asset, isLoading} = useAsset(denom);
    const resolved = asset && hasActivityPage(asset.denom) ? asset : undefined;
    const kit = useTokenBrandKit(resolved?.denom);
    const {pools} = useLiquidityPools();
    const {opportunities} = useEarnOpportunities(resolved?.denom);
    const {tokenDao} = useTokenDao(resolved?.denom);

    // A known token renders at once, even while balances reload; "not found" waits for the assets.
    if ((!resolved && isLoading) || (resolved && !kit)) {
        return <TokenSiteTheme kit={DEFAULT_DENOM_BRANDING}><Loading/></TokenSiteTheme>;
    }

    if (!resolved || !kit) {
        return <TokenNotFound/>;
    }

    // The token page's links, leading back to it.
    const sections = siteSections({
        denom: resolved.denom,
        hasDao: tokenDao?.status === "qualifies",
        hasEarn: opportunities.length > 0,
        hasTrade: isTradable(resolved.denom, pools),
        page: "inner",
    });

    return (
        <TokenSiteTheme kit={kit}>
            <TokenFeeModeProvider denom={resolved.denom}>
                <TokenWalletProvider>
                    <SiteFrame footer={<SiteFooter asset={resolved}/>}>
                        <Box
                            aria-hidden="true"
                            data-testid="token-site-glow"
                            position="absolute"
                            insetX="0"
                            top="0"
                            h={{base: "420px", md: "560px"}}
                            bgImage={ts.glow}
                            opacity={0.5}
                            pointerEvents="none"
                        />
                        <SiteHeader asset={resolved} sections={sections} current={current} homeHref={tokenPagePath(resolved.denom)}/>
                        <chakra.main position="relative" {...tsContainer}>
                            {children(resolved)}
                        </chakra.main>
                    </SiteFrame>
                    <WalletDrawer asset={resolved}/>
                </TokenWalletProvider>
            </TokenFeeModeProvider>
        </TokenSiteTheme>
    );
}
