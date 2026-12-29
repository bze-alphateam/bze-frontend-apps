'use client';

import {chakra} from "@chakra-ui/react";
import {LuCheck, LuCopy} from "react-icons/lu";

import {useCopy} from "../activity/parts";
import {ts} from "../kit";

/** The button beside a DAO's short address that copies the whole one. */
export function CopyAddress({address}: { address: string }) {
    const {copied, copy} = useCopy(address);
    const Icon = copied ? LuCheck : LuCopy;

    return (
        <chakra.button
            type="button"
            aria-label={copied ? "Copied" : "Copy the DAO address"}
            onClick={copy}
            display="inline-flex"
            p="6px"
            border="0"
            bg="transparent"
            color={ts.muted}
            cursor="pointer"
            _focusVisible={{outline: `2px solid ${ts.fg}`, outlineOffset: "2px"}}
        >
            <Icon size={15} aria-hidden="true"/>
        </chakra.button>
    );
}
