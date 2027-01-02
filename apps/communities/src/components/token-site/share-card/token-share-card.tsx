import {contrastText} from "@bze/bze-ui-kit/server";

import {CARD_HEIGHT, CARD_WIDTH, type TokenCard} from "@/lib/token-site/share-card";

/**
 * The token's share card, drawn by `next/og` (Satori): only the CSS Satori knows, so every box with
 * more than one child is a flex box, colours are plain hex and the logo has a fixed size. The token
 * keeps its own look; the only BeeZee mark is the small "BeeZee Communities" line. The name and the
 * ticker stay on one line each, so nothing can push the tagline off the card.
 */

const PADDING_X = 72;
const LOGO_SIZE = 240;
const LOGO_GAP = 56;
const TEXT_WIDTH = CARD_WIDTH - 2 * PADDING_X - LOGO_SIZE - LOGO_GAP;
const TAGLINE = "Stake · Earn · Burn on BeeZee";

/** At most `max` characters, cut by code point so a character is never split. */
const clip = (text: string, max: number) => {
    const chars = Array.from(text);
    return chars.length <= max ? text : `${chars.slice(0, max - 1).join("").trimEnd()}…`;
};

/** Longer names get a smaller size, so one line holds them (~0.65 em a character at worst). */
const nameSize = (length: number) => (length <= 12 ? 76 : length <= 18 ? 56 : 44);

const NAME_MAX = 24;
const TICKER_MAX = 12;

const monogramOf = ({ticker, name}: TokenCard) =>
    Array.from(ticker || name).filter((char) => /[\p{L}\p{N}]/u.test(char)).slice(0, 3).join("").toUpperCase() || "?";

const oneLine = {display: "flex", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", maxWidth: TEXT_WIDTH} as const;

export function TokenShareCard({card, logo}: {card: TokenCard; logo?: string}) {
    const {background, text, primary, secondary} = card.colors;
    const monogram = monogramOf(card);
    const name = clip(card.name, NAME_MAX);

    return (
        <div
            data-testid="token-share-card"
            style={{
                width: CARD_WIDTH,
                height: CARD_HEIGHT,
                display: "flex",
                flexDirection: "column",
                justifyContent: "space-between",
                padding: `56px ${PADDING_X}px`,
                backgroundColor: background,
                color: text,
            }}
        >
            <div style={{display: "flex", fontSize: 28, color: secondary}}>BeeZee Communities</div>

            <div style={{display: "flex", alignItems: "center", height: LOGO_SIZE}}>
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

                <div style={{display: "flex", flexDirection: "column", marginLeft: LOGO_GAP, width: TEXT_WIDTH}}>
                    <div data-testid="token-share-card-name" style={{...oneLine, fontSize: nameSize(Array.from(name).length), lineHeight: 1.1}}>{name}</div>
                    {card.ticker ? (
                        <div data-testid="token-share-card-ticker" style={{...oneLine, fontSize: 48, marginTop: 12, color: primary}}>{clip(card.ticker, TICKER_MAX)}</div>
                    ) : null}
                </div>
            </div>

            <div style={{display: "flex", alignItems: "center", justifyContent: "space-between"}}>
                <div style={{display: "flex", fontSize: 34, color: secondary}}>{TAGLINE}</div>
                <div style={{display: "flex", width: 160, height: 12, borderRadius: 6, backgroundColor: primary}}/>
            </div>
        </div>
    );
}
