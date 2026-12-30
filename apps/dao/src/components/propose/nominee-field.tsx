'use client';

import {createContext, useContext, type ReactNode} from 'react';
import {chakra, CloseButton, Flex, Input, type InputProps} from '@chakra-ui/react';
import {LuSearch} from 'react-icons/lu';
import {useNomineeSearch, nomineeDaoLine, truncateAddress, type DaoSearchClient} from '@bze/bze-ui-kit';

/** The DAO search of the nominee fields; null (the default) leaves them paste only. Pages provide the live one. */
const DaoSearchContext = createContext<DaoSearchClient | null>(null);

export const DaoSearchProvider = ({value, children}: {value: DaoSearchClient | null; children: ReactNode}) => (
    <DaoSearchContext.Provider value={value}>{children}</DaoSearchContext.Provider>
);

interface Props {
    /** The nominee's address (what the form keeps): never the typed name. */
    value: string;
    onChange: (address: string) => void;
    /** The input's look, the form's own. */
    inputStyle?: InputProps;
    placeholder?: string;
    testId?: string;
    /** Addresses never looked up (the DAO itself, its admin): the nominee check refuses them, and the field keeps them as typed. */
    noLookup?: readonly string[];
    /** The line under a picked DAO; null for none. The default says its voters have to accept. */
    daoLine?: ((name: string) => string) | null;
}

/**
 * The nominee field (F7, row 45): typing a name lists DAOs from BZE Scan's name search (name, "Governed by …", short
 * address); picking one, or pasting the address of one, shows its name and address with a clear button and the line
 * that its voters have to accept. Pasting any bze1… address still works, and with Scan down (or a Scan without the
 * search) the field is paste only. The form keeps only the address, so a draft or an edit shows the same thing.
 */
export const NomineeField = ({value, onChange, inputStyle, placeholder = 'Search a DAO by name, or paste bze1…', testId = 'nominee', noLookup = [], daoLine = nomineeDaoLine}: Props) => {
    const search = useContext(DaoSearchContext);
    const {typed, type, picked: dao, pick, clear, answer} = useNomineeSearch({value, onChange, search, noLookup});
    if (dao) {
        return (
            <Flex direction="column" gap="8px" w="100%" data-testid="nominee-picked">
                <Flex align="center" gap="12px" px="14px" py="10px" borderRadius="12px" borderWidth="1px" borderColor="app.border" bg="hg.inset" minW="0">
                    <Flex direction="column" gap="2px" minW="0" flex="1">
                        {/* not 900: the wallet kit stylesheet's Inter face at that weight fails to load and the text turns serif */}
                        <chakra.strong fontWeight="700" fontSize="15px" overflowWrap="anywhere" data-testid="nominee-picked-name">{dao.name}</chakra.strong>
                        <chakra.span fontFamily="mono" fontSize="13px" color="hg.text.secondary" title={dao.address}>{truncateAddress(dao.address)}</chakra.span>
                    </Flex>
                    <CloseButton size="sm" aria-label="Clear the nominee" onClick={clear} data-testid="nominee-clear" />
                </Flex>
                {daoLine && <chakra.span fontSize="13px" lineHeight="1.5" color="hg.text.secondary" data-testid="nominee-dao-line">{daoLine(dao.name)}</chakra.span>}
            </Flex>
        );
    }

    return (
        <Flex direction="column" gap="8px" w="100%" minW="0">
            <chakra.div position="relative" w="100%">
                {search && <chakra.span position="absolute" insetStart="14px" top="50%" transform="translateY(-50%)" color="hg.text.faint" display="inline-flex" aria-hidden zIndex="1"><LuSearch size={16} /></chakra.span>}
                <Input
                    {...inputStyle}
                    ps={search ? '40px' : undefined}
                    placeholder={search ? placeholder : 'bze1…'}
                    autoCapitalize="none"
                    spellCheck={false}
                    value={typed}
                    onChange={(e) => type(e.target.value)}
                    data-testid={testId}
                />
            </chakra.div>
            {answer?.state === 'ok' && answer.items.length > 0 && (
                <chakra.ul m="0" p="4px" listStyleType="none" borderRadius="12px" borderWidth="1px" borderColor="hg.hairline" bg="hg.card" display="flex" flexDirection="column" gap="2px" data-testid="nominee-results">
                    {answer.items.map((d) => (
                        <li key={d.id}>
                            <chakra.button
                                type="button" w="100%" display="flex" gap="12px" alignItems="center" justifyContent="space-between" textAlign="start" px="10px" py="8px" borderRadius="10px"
                                bg="transparent" cursor="pointer" _hover={{bg: 'hg.hoverFill'}} onClick={() => pick(d.address)} data-testid={`nominee-result-${d.id}`}
                            >
                                <Flex direction="column" gap="2px" minW="0">
                                    <chakra.strong fontWeight="700" fontSize="14px" overflowWrap="anywhere">{d.name}</chakra.strong>
                                    <chakra.span fontSize="12px" color="hg.text.faint">{d.governed}</chakra.span>
                                </Flex>
                                <chakra.span fontFamily="mono" fontSize="12px" color="hg.text.secondary" flex="none" title={d.address}>{truncateAddress(d.address)}</chakra.span>
                            </chakra.button>
                        </li>
                    ))}
                </chakra.ul>
            )}
            {answer?.state === 'ok' && answer.items.length === 0 && <chakra.span fontSize="12px" color="hg.text.faint" data-testid="nominee-no-results">No DAO by that name. You can paste an address instead.</chakra.span>}
            {answer?.state === 'unavailable' && <chakra.span fontSize="12px" color="hg.text.faint" data-testid="nominee-search-down">Searching by name needs BZE Scan, which is not answering. Paste the address instead.</chakra.span>}
        </Flex>
    );
};
