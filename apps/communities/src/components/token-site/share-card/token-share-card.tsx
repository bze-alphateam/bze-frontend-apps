import {contrastText} from "@bze/bze-ui-kit/server";

import {CARD_HEIGHT, CARD_WIDTH, type TokenCard} from "@/lib/token-site/share-card";

/**
 * The token's share card, drawn by `next/og` (Satori): only the CSS Satori knows, so every box with
 * more than one child is a flex box, colours are plain hex and the logo has a fixed size. The token
 * keeps its own look; the only BeeZee mark is the small "BeeZee Communities" line.
 */

const LOGO_SIZE = 240;
const TAGLINE = "Stake · Earn · Burn on BeeZee";

const clip = (text: string, max: number) => (text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`);

/** The first characters of the ticker, for a token without a logo. */
export const tokenMonogram = (ticker: string) => ticker.replace(/[^\p{L}\p{N}]/gu, "").slice(0, 3).toUpperCase() || "?";

export function TokenShareCard({card, logo}: {card: TokenCard; logo?: string}) {
    const {background, text, primary, secondary} = card.colors;
    const monogram = tokenMonogram(card.ticker);

    return (
        <div
            data-testid="token-share-card"
            style={{
                width: CARD_WIDTH,
                height: CARD_HEIGHT,
                display: "flex",
                flexDirection: "column",
                justifyContent: "space-between",
                padding: "56px 72px",
                backgroundColor: background,
                color: text,
            }}
        >
            <div style={{display: "flex", fontSize: 28, color: secondary}}>BeeZee Communities</div>

            <div style={{display: "flex", alignItems: "center"}}>
                {logo ? (
                    // eslint-disable-next-line @next/next/no-img-element -- drawn by Satori, not the browser
                    <img data-testid="token-share-card-logo" src={logo} width={LOGO_SIZE} height={LOGO_SIZE} alt="" style={{borderRadius: LOGO_SIZE / 2}}/>
                ) : (
                    <div
                        data-testid="token-share-card-monogram"
                        style={{
                            width: LOGO_SIZE,
                            height: LOGO_SIZE,
                            borderRadius: LOGO_SIZE / 2,
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            backgroundColor: primary,
                            color: contrastText(primary),
                            fontSize: monogram.length > 2 ? 80 : 104,
                        }}
                    >
                        {monogram}
                    </div>
                )}

                <div style={{display: "flex", flexDirection: "column", marginLeft: 56, maxWidth: CARD_WIDTH - 144 - LOGO_SIZE - 56}}>
                    <div style={{display: "flex", fontSize: 76, lineHeight: 1.1}}>{clip(card.name, 28)}</div>
                    <div style={{display: "flex", fontSize: 48, marginTop: 12, color: primary}}>{clip(card.ticker, 16)}</div>
                </div>
            </div>

            <div style={{display: "flex", alignItems: "center", justifyContent: "space-between"}}>
                <div style={{display: "flex", fontSize: 34, color: secondary}}>{TAGLINE}</div>
                <div style={{display: "flex", width: 160, height: 12, borderRadius: 6, backgroundColor: primary}}/>
            </div>
        </div>
    );
}
