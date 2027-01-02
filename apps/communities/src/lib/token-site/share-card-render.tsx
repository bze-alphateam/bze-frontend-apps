import {ImageResponse} from "next/og";

import {TokenShareCard} from "@/components/token-site/share-card/token-share-card";
import {CARD_HEIGHT, CARD_WIDTH, type CardRenderer} from "@/lib/token-site/share-card";

/**
 * Draws the card with `next/og`. `ImageResponse` renders inside its body stream, so a failure
 * would only show once the 200 is sent: the bytes are read here instead, and a failed render
 * rejects, which lets the route fall back to the monogram or the default image.
 */
export const ogCardRenderer: CardRenderer = {
    render: (card, logo) => new ImageResponse(<TokenShareCard card={card} logo={logo}/>, {width: CARD_WIDTH, height: CARD_HEIGHT}).arrayBuffer(),
};
