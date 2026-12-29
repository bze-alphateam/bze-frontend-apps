'use client';

import {useCallback, useState} from "react";
import {Box, chakra} from "@chakra-ui/react";
import {LuCheck} from "react-icons/lu";
import {type Asset, clearPendingAt, type Dao, LEDGER_NOTE, tokenDaoTxKey, truncateAddress, useSDKTx, useTokenHandOver} from "@bze/bze-ui-kit";

import {tokenPagePath} from "@/hooks/useNavigation";
import {setupStorage, useDaoReads, useReloadAfterProposalTx} from "@/hooks/token-site/useDaoReads";
import {useReloadToken} from "@/hooks/token-site/useReloadToken";

import {TsButton, TsFeaturedCard, TsNotice} from "../../kit";
import {DaoRows, mono, Muted, TextButton, TextLink} from "../bits";
import {CopyAddress} from "../copy-address";
import {Panel, TxLink} from "../proposal/tx-panel";
import {CreateHero, TwoSignatures} from "./parts";

type HandOver = ReturnType<typeof useTokenHandOver>;

/** Where the last attempt stands. */
function Attempt({denom, handOver: {state, checking, check, allowResubmit}}: { denom: string; handOver: HandOver }) {
    switch (state.phase) {
        case "idle":
        case "done":
            return null;
        case "working":
            return (
                <Panel title="Confirm in your wallet" testId="hand-over-working">
                    <span>Nothing happens until you approve there.</span>
                    <Muted>Waiting for the wallet…</Muted>
                </Panel>
            );
        case "failed": {
            const title = state.stage === "chain" ? "The chain refused it" : state.stage === "prepare" ? "The chain would refuse it" : "Not sent";
            return (
                <Panel tone={state.stage === "sign" ? "info" : "danger"} title={title} testId="hand-over-failed">
                    <span>{state.message}</span>
                    {state.stage === "prepare" && <Muted>Nothing was signed or paid.</Muted>}
                    <TxLink denom={denom} hash={state.hash}/>
                </Panel>
            );
        }
        case "unconfirmed":
            return (
                <Panel tone="warning" title="Taking longer than usual" testId="hand-over-unconfirmed">
                    <span>{"That doesn't mean it failed, so don't send it again yet."}</span>
                    {state.note && <span>{state.note}</span>}
                    <TxLink denom={denom} hash={state.hash ?? undefined}/>
                    <TextButton disabled={checking} onClick={() => void check()}>{checking ? "Checking…" : "Check again"}</TextButton>
                    {/* One click: a second one the first made pointless is refused, and costs no creation fee. */}
                    <TextButton textAlign="left" disabled={checking} onClick={allowResubmit}>I checked: it did not land, let me send it again</TextButton>
                </Panel>
            );
    }
}

interface HandOverPageProps {
    asset: Asset;
    /** The token's admin, which signs. */
    wallet: string;
    /** The DAO that was created and waits for the token. */
    dao: Dao;
    /** What creating the DAO cost. */
    fee: string;
    onFinished: (dao: Dao) => void;
}

/** The second signature: the DAO becomes the token's admin, and from then on it is the token's DAO. */
export function HandOverPage({asset, wallet, dao, fee, onFinished}: HandOverPageProps) {
    const {denom, ticker} = asset;
    const {setup: chain} = useDaoReads();
    const {tx} = useSDKTx();
    const [storage] = useState(setupStorage);
    const reloadDaos = useReloadAfterProposalTx(denom);
    const reloadToken = useReloadToken(denom);

    const onDone = useCallback(() => {
        clearPendingAt(storage, tokenDaoTxKey(denom, wallet));
        onFinished(dao);
        void reloadDaos();
        void reloadToken();
    }, [storage, denom, wallet, dao, onFinished, reloadDaos, reloadToken]);
    const handOver = useTokenHandOver({sign: tx, denom, wallet, daoId: dao.id, storage, chain, onDone});
    const {phase} = handOver.state;

    return (
        <>
            <CreateHero asset={asset} title="One more step"/>
            <TsFeaturedCard maxW="640px" p={{base: "16px", md: "32px"}} display="flex" flexDirection="column" gap="20px">
                <Box as="span" color="hg.success.text" aria-hidden="true"><LuCheck size={32}/></Box>
                <chakra.h2 m="0" fontSize={{base: "24px", md: "28px"}} lineHeight="1.2" fontWeight={800} overflowWrap="anywhere">{`${dao.name} is created`}</chakra.h2>
                <TwoSignatures ticker={ticker} fee={fee} current={2}/>
                <TsNotice tone="warning">{`You stop being ${ticker}'s admin. From then on its stakers decide, by vote. You can't undo this.`}</TsNotice>
                <DaoRows
                    rows={[
                        {id: "token", label: "Token", value: ticker},
                        {id: "admin-now", label: "Admin now", value: "You"},
                        {
                            id: "new-admin", label: "New admin", value: dao.name,
                            sub: <><chakra.span title={dao.address} {...mono}>{truncateAddress(dao.address)}</chakra.span><CopyAddress address={dao.address}/></>,
                        },
                    ]}
                />
                <TsButton minH="48px" disabled={phase !== "idle" && phase !== "failed"} onClick={() => void handOver.submit()}>{`Make it ${ticker}'s admin`}</TsButton>
                <Muted fontSize="12px">{LEDGER_NOTE}</Muted>
                <Attempt denom={denom} handOver={handOver}/>
                <TextLink href={tokenPagePath(denom)} alignSelf="center" minH="44px">Later</TextLink>
            </TsFeaturedCard>
        </>
    );
}
