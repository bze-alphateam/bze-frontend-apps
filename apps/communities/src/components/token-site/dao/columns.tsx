import React from "react";
import {Box, Flex} from "@chakra-ui/react";

/** A form and what goes beside it; one column on a phone. */
export const Columns = ({main, aside}: { main: React.ReactNode; aside: React.ReactNode }) => (
    <Flex wrap="wrap" align="flex-start" gap={{base: "16px", md: "20px"}}>
        <Box flex="999 1 560px" minW="0" maxW="100%">{main}</Box>
        <Box as="aside" flex="1 1 340px" minW="0" maxW="100%">{aside}</Box>
    </Flex>
);
