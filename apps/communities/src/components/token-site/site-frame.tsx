'use client';

import React from "react";
import {Box, Flex, type FlexProps} from "@chakra-ui/react";

import {tsFullHeight} from "./kit";

interface SiteFrameProps extends FlexProps {
    footer: React.ReactNode;
}

/**
 * The column of a token site page: `children` (header and content) take the room left over, so the
 * footer sits at the bottom of the viewport on a short page and after the content on a long one.
 * Both are plain blocks inside, so their centred containers keep the full width.
 */
export function SiteFrame({footer, children, ...props}: SiteFrameProps) {
    return (
        <Flex direction="column" position="relative" css={tsFullHeight} {...props}>
            <Box flex="1 0 auto">{children}</Box>
            <Box>{footer}</Box>
        </Flex>
    );
}
