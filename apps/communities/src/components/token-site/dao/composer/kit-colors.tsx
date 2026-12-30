'use client';

import React from "react";
import {Box, type BoxProps} from "@chakra-ui/react";
import {InfoTip} from "@bze/bze-ui-kit";

import {ts, tsMix} from "../../kit";

const color = (name: string) => `--chakra-colors-${name}`;

// ui-kit's own parts draw with the app's Hive Glow colours: here those names point at the token's kit.
const VARS = {
    [color("app-solid")]: ts.pri,
    [color("app-contrast")]: ts.onPri,
    [color("app-border")]: tsMix(ts.pri, 45, "transparent"),
    [color("app-subtle")]: tsMix(ts.pri, 10, "transparent"),
    [color("app-muted")]: tsMix(ts.pri, 20, "transparent"),
    [color("app-fg")]: ts.pri,
    [color("app-focus-ring")]: ts.pri,
    [color("hg-card")]: ts.card,
    [color("hg-inset")]: ts.inset,
    [color("hg-raised")]: ts.card,
    [color("hg-hairline")]: ts.border,
    [color("hg-divider")]: ts.border,
    [color("hg-line-strong")]: ts.borderStrong,
    [color("hg-secondary-fill")]: tsMix(ts.fg, 4, "transparent"),
    [color("hg-hover-fill")]: ts.hover,
    [color("hg-link")]: ts.pri,
    [color("hg-accent")]: ts.pri,
    [color("hg-button-text")]: ts.onPri,
    [color("hg-text")]: ts.fg,
    [color("hg-text-secondary")]: ts.muted,
    [color("hg-text-muted")]: ts.muted,
    [color("hg-text-faint")]: ts.muted,
    [color("fg")]: ts.fg,
    [color("fg-muted")]: ts.muted,
    [color("border")]: ts.border,
    "--chakra-gradients-app-button": ts.gradient,
    "--chakra-gradients-app-button-hover": ts.gradient,
} as React.CSSProperties;

/** Draws the ui-kit parts inside it in the token's colours. */
export const KitColors = (props: BoxProps) => <Box color={ts.fg} {...props} style={{...VARS, ...props.style}}/>;

/** ui-kit's toggletip in the token's colours. */
export const Tip = ({label, children, align = "start"}: { label: string; children: React.ReactNode; align?: "start" | "center" | "end" }) => (
    <KitColors as="span" display="inline-flex"><InfoTip label={label} align={align}>{children}</InfoTip></KitColors>
);
