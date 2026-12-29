'use client';

import React, {useEffect, useRef} from "react";
import {createPortal} from "react-dom";
import {Box, chakra, Flex} from "@chakra-ui/react";
import {LuX} from "react-icons/lu";

import {tokenSiteModeCss, useTokenSiteTheme} from "./theme";
import {ts} from "./tokens";

interface OverlayProps {
    open: boolean;
    onClose: () => void;
    /** Accessible name and visible heading. */
    title: string;
    /** A quiet line under the heading: what the dialog is about. */
    subtitle?: React.ReactNode;
    /** Shown before the heading (e.g. the token's mark). */
    icon?: React.ReactNode;
    children: React.ReactNode;
}

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Keeps Tab and Shift+Tab inside `container` (the layer is modal). */
function trapTab(event: KeyboardEvent, container: HTMLElement) {
    const focusable = Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE));
    if (focusable.length === 0) {
        event.preventDefault();
        container.focus();
        return;
    }

    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    const active = document.activeElement;
    const outside = !container.contains(active);
    if (event.shiftKey && (active === first || active === container || outside)) {
        event.preventDefault();
        last.focus();
    } else if (!event.shiftKey && (active === last || outside)) {
        event.preventDefault();
        first.focus();
    }
}

interface LayerProps extends OverlayProps {
    placement: "right" | "center";
    /** A dialog that sits at the bottom edge of a phone. */
    sheet?: boolean;
    /** A dialog for more than a short form. */
    wide?: boolean;
}

/**
 * The portaled layer behind `TsDrawer` and `TsDialog`. It renders under `document.body`, outside
 * the `TokenSiteTheme` element, so it re-applies the theme variables on its own root.
 */
function OverlayLayer({open, onClose, title, subtitle, icon, children, placement, sheet, wide}: LayerProps) {
    const {vars} = useTokenSiteTheme();
    const panel = useRef<HTMLDivElement>(null);
    // Read when needed: a new function on every render must not open the layer again (it would take the focus back).
    const closeRef = useRef(onClose);
    useEffect(() => {
        closeRef.current = onClose;
    }, [onClose]);

    useEffect(() => {
        if (!open) return;
        const opener = document.activeElement as HTMLElement | null;
        panel.current?.focus();

        const onKey = (event: KeyboardEvent) => {
            // A list or a tip open inside the layer takes the first Escape for itself.
            if (event.key === "Escape" && !event.defaultPrevented) closeRef.current();
            if (event.key === "Tab" && panel.current) trapTab(event, panel.current);
        };
        document.addEventListener("keydown", onKey);

        // The focused element can leave with a part of the content, which drops the focus on the page's body: back
        // into the layer then. A focus somewhere else (a wallet's own window) is left alone.
        const lostFocus = new MutationObserver(() => {
            const active = document.activeElement;
            if (!active || active === document.body) panel.current?.focus();
        });
        if (panel.current) lostFocus.observe(panel.current, {childList: true, subtree: true});

        return () => {
            lostFocus.disconnect();
            document.removeEventListener("keydown", onKey);
            // Back to whatever opened the layer, as long as it is still on the page.
            if (opener?.isConnected) opener.focus();
        };
    }, [open]);

    if (!open || typeof document === "undefined") return null;

    const isDrawer = placement === "right";
    const maxW = wide ? "760px" : "480px";

    return createPortal(
        <Box
            data-testid="token-site-layer"
            style={vars as React.CSSProperties}
            css={tokenSiteModeCss}
            position="fixed"
            inset="0"
            zIndex="modal"
            color={ts.fg}
            fontFamily={ts.font}
        >
            {/* The app's backdrop, as behind ui-kit's dialogs and sidebar: dark in both colour modes. */}
            <Box data-testid="token-site-backdrop" position="absolute" inset="0" bg="hg.backdrop" onClick={onClose} aria-hidden="true"/>
            <Flex
                ref={panel}
                role="dialog"
                aria-modal="true"
                aria-label={title}
                tabIndex={-1}
                direction="column"
                gap="20px"
                position="absolute"
                bg={ts.bg}
                overflowY="auto"
                outline="none"
                p="24px"
                {...(isDrawer
                    ? {
                        top: "0", right: "0", bottom: "0", w: {base: "100%", md: "420px"},
                        borderLeftWidth: "1px", borderStyle: "solid", borderColor: ts.border,
                        borderRadius: {base: "0", md: "16px 0 0 16px"},
                        boxShadow: "-30px 0 80px -40px rgba(0, 0, 0, 0.6)",
                    }
                    : {
                        top: "50%", left: "50%", transform: "translate(-50%, -50%)",
                        w: "calc(100% - 32px)", maxW, maxH: "calc(100% - 32px)", borderRadius: "20px",
                        borderWidth: "1px", borderStyle: "solid", borderColor: ts.border,
                        gap: "14px",
                        boxShadow: "0 40px 100px -40px rgba(0, 0, 0, 0.7)",
                        ...(sheet ? {
                            top: {base: "auto", md: "50%"}, bottom: {base: "0", md: "auto"}, left: {base: "0", md: "50%"},
                            transform: {base: "none", md: "translate(-50%, -50%)"},
                            w: {base: "100%", md: "calc(100% - 32px)"}, maxW: {base: "100%", md: maxW},
                            borderRadius: {base: "24px 24px 0 0", md: "20px"},
                        } : {}),
                    })}
            >
                <Flex align="center" justify="space-between" gap="12px">
                    <Flex align="center" gap="10px" minW="0">
                        {icon}
                        <Box minW="0">
                            <chakra.h2 m="0" fontSize={{base: "18px", md: "20px"}} fontWeight={700}>{title}</chakra.h2>
                            {subtitle && <chakra.p m="0" fontSize="13px" color={ts.muted} overflowWrap="anywhere">{subtitle}</chakra.p>}
                        </Box>
                    </Flex>
                    <chakra.button
                        type="button"
                        aria-label="Close"
                        onClick={onClose}
                        display="inline-flex"
                        alignItems="center"
                        justifyContent="center"
                        w="44px"
                        h="44px"
                        flexShrink={0}
                        borderRadius="12px"
                        borderWidth="1px"
                        borderStyle="solid"
                        borderColor={ts.borderStrong}
                        bg="transparent"
                        color={ts.fg}
                        cursor="pointer"
                    >
                        <LuX aria-hidden="true"/>
                    </chakra.button>
                </Flex>
                {children}
            </Flex>
        </Box>,
        document.body,
    );
}

/** Right-hand drawer (420 px, full width on phones), e.g. the wallet. */
export function TsDrawer(props: OverlayProps) {
    return <OverlayLayer {...props} placement="right"/>;
}

/** Centred dialog, e.g. stake or burn confirmations; with `sheet` it sits at the bottom edge of a phone, `wide` has room for a longer form. */
export function TsDialog(props: OverlayProps & Pick<LayerProps, "sheet" | "wide">) {
    return <OverlayLayer {...props} placement="center"/>;
}
