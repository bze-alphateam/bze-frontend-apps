'use client'

import {useEffect, useState} from 'react';
import {chakra, HStack, IconButton} from '@chakra-ui/react';
import {LuCheck, LuCopy} from 'react-icons/lu';
import {truncateAddress} from '../../utils/address';
import {copyToClipboard} from '../../utils/clipboard';
import {DrawerKV, DrawerMono} from './drawer-kit';

interface TransferAddressRowProps {
    label: 'From' | 'To';
    /** The address as the wallet reports it now; undefined while the wallet has not answered yet. */
    address: string | undefined;
}

const AddressValue = ({label, address}: { label: string; address: string }) => {
    const [full, setFull] = useState(false);
    const [copied, setCopied] = useState(false);

    useEffect(() => {
        if (!copied) return;
        const timer = setTimeout(() => setCopied(false), 1500);
        return () => clearTimeout(timer);
    }, [copied]);

    return (
        <HStack as="span" gap="2px" justify="flex-end">
            <chakra.button
                type="button"
                title={address}
                aria-expanded={full}
                cursor="pointer"
                minW="0"
                textAlign="right"
                overflowWrap="anywhere"
                onClick={() => setFull(f => !f)}
            >
                <DrawerMono size={12}>{full ? address : truncateAddress(address)}</DrawerMono>
            </chakra.button>
            <IconButton
                aria-label={`Copy "${label}" address`}
                size="2xs"
                variant="ghost"
                color={copied ? 'hg.success.text' : 'hg.text.muted'}
                onClick={async () => setCopied(await copyToClipboard(address))}
            >
                {copied ? <LuCheck/> : <LuCopy/>}
            </IconButton>
        </HStack>
    );
};

/** One end of a cross-chain transfer: the shortened address (full on hover or tap) with a copy button. */
export const TransferAddressRow = ({label, address}: TransferAddressRowProps) => (
    <chakra.div data-testid={`transfer-address-${label.toLowerCase()}`}>
        <DrawerKV label={label} size={12}>
            {address
                // Keyed by address: a new one starts shortened and not copied.
                ? <AddressValue key={address} label={label} address={address}/>
                : <chakra.span color="hg.text.faint">Waiting for your wallet…</chakra.span>}
        </DrawerKV>
    </chakra.div>
);
