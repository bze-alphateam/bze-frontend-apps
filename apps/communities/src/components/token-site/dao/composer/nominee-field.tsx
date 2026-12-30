'use client';

import React from "react";
import {chakra, Flex} from "@chakra-ui/react";
import {LuX} from "react-icons/lu";
import {truncateAddress, useNomineeSearch} from "@bze/bze-ui-kit";

import {useDaoReads} from "@/hooks/token-site/useDaoReads";

import {TsInset, ts} from "../../kit";
import {mono, Muted} from "../bits";
import {AddressField} from "./fields";

interface NomineeFieldProps {
    label: string;
    hint?: string;
    /** The address; a typed name never leaves the field. */
    value: string;
    onChange: (address: string) => void;
    /** Addresses that are never looked up: the DAO's own. */
    noLookup: readonly string[];
    /** Under a picked DAO. */
    daoLine?: (name: string) => string;
}

/** An account, or a DAO found by its name. */
export function NomineeField({label, hint, value, onChange, noLookup, daoLine}: NomineeFieldProps) {
    const {daoSearch: search} = useDaoReads();
    const {typed, type, picked, pick, clear, answer} = useNomineeSearch({value, onChange, search, noLookup});

    if (picked) {
        return (
            <Flex direction="column" gap="6px" role="group" aria-label={label}>
                <chakra.span fontSize="14px" fontWeight={600}>{label}</chakra.span>
                <TsInset display="flex" alignItems="center" gap="12px" pl="14px" py="4px">
                    <Flex direction="column" flex="1" minW="0">
                        <chakra.strong fontSize="15px" overflowWrap="anywhere">{picked.name}</chakra.strong>
                        <Muted {...mono} title={picked.address}>{truncateAddress(picked.address)}</Muted>
                    </Flex>
                    <chakra.button type="button" aria-label="Clear the nominee" onClick={clear} w="44px" h="44px" display="inline-flex" alignItems="center" justifyContent="center" border="0" bg="transparent" color={ts.muted} cursor="pointer">
                        <LuX size={16} aria-hidden="true"/>
                    </chakra.button>
                </TsInset>
                {daoLine && <Muted>{daoLine(picked.name)}</Muted>}
            </Flex>
        );
    }

    return (
        <Flex direction="column" gap="6px">
            <AddressField
                label={label}
                hint={hint}
                placeholder={search ? "bze1… or DAO name" : "bze1…"}
                value={typed}
                onChange={(event) => type(event.target.value)}
            />
            {answer?.state === "ok" && answer.items.length > 0 && (
                <TsInset as="ul" aria-label="DAOs" m="0" p="4px" listStyleType="none">
                    {answer.items.map((dao) => (
                        <li key={dao.id}>
                            <chakra.button
                                type="button"
                                onClick={() => pick(dao.address)}
                                display="flex"
                                alignItems="center"
                                justifyContent="space-between"
                                gap="12px"
                                w="100%"
                                minH="44px"
                                px="10px"
                                py="6px"
                                font="inherit"
                                textAlign="left"
                                color={ts.fg}
                                bg="transparent"
                                border="0"
                                borderRadius="10px"
                                cursor="pointer"
                                _hover={{bg: ts.hover}}
                            >
                                <chakra.span minW="0">
                                    <chakra.strong display="block" fontSize="14px" overflowWrap="anywhere">{dao.name}</chakra.strong>
                                    <Muted>{dao.governed}</Muted>
                                </chakra.span>
                                <Muted {...mono} title={dao.address}>{truncateAddress(dao.address)}</Muted>
                            </chakra.button>
                        </li>
                    ))}
                </TsInset>
            )}
            {answer?.state === "ok" && answer.items.length === 0 && <Muted>No DAO by that name. You can paste an address instead.</Muted>}
            {answer?.state === "unavailable" && <Muted>Searching by name needs BZE Scan, which is not answering. Paste the address instead.</Muted>}
        </Flex>
    );
}
