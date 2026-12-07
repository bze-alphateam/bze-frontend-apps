'use client';

import {useState} from 'react';
import {Box, Button, chakra, Flex} from '@chakra-ui/react';
import {hgVariant, Notice, useBZETx, type TxFailureDetails} from '@bze/bze-ui-kit';
import type {EncodeObject} from '@bze/bzejs/types';
import {GUARDIAN_MSG} from '@/lib/guardian/messages';
import {reviewMsg} from '@/lib/guardian/review';
import type {DenomResolver} from '@/lib/governance/details';

// The step between a form and the wallet: the exact message (type URL and the
// fields the chain reads back from the signed bytes), what it does in plain
// words, and that only governance undoes it. Signing simulates first and stops
// before the wallet opens when the chain would refuse the message.

/**
 * Direct (protobuf) signing on the x/dao path: the amino JSON on this chain drops zero values,
 * and a 0 % rate-limit quota must reach the chain as "0". No signing with a fallback fee when
 * the simulation fails, and the page shows the outcome itself.
 */
const GUARDIAN_TX_OPTIONS = {useDirectSign: true, abortOnSimulationError: true, toasts: false} as const;

const DIRECT_HINT = 'This wallet may not sign in direct mode (a Ledger account cannot). Use a software account in Keplr or Leap.';

type Outcome =
    | {kind: 'idle'}
    | {kind: 'signing'}
    | {kind: 'done'; txHash?: string}
    | {kind: 'failed'; reason: string; details?: TxFailureDetails};

const isHalt = (msg: EncodeObject) => msg.typeUrl === GUARDIAN_MSG.haltChain;

/** What a failure means, by where the transaction stopped. */
function FailureNotice({msg, reason, details}: {msg: EncodeObject; reason: string; details?: TxFailureDetails}) {
    // Broadcast, then lost without the chain's answer (no code): the outcome is unknown, as after a timeout.
    // A halt does exactly this: the nodes stop and the RPC goes away.
    const stage = details?.stage === 'chain' && details.txHash && details.code === undefined ? 'timeout' : details?.stage;
    switch (stage) {
        case 'prepare':
            return (
                <Notice status="danger" title="The chain would refuse this: nothing was signed.">
                    <chakra.span display="block">{reason}</chakra.span>
                    {details?.rawLog && details.rawLog !== reason && (
                        <chakra.code display="block" mt="6px" fontSize="12px" wordBreak="break-all">{details.rawLog}</chakra.code>
                    )}
                </Notice>
            );
        case 'sign':
            return (
                <Notice status="danger" title="The wallet did not sign it. Nothing was sent.">
                    <chakra.span display="block">{reason}</chakra.span>
                    <chakra.span display="block" mt="6px">{DIRECT_HINT}</chakra.span>
                </Notice>
            );
        case 'timeout':
            return isHalt(msg) ? (
                <Notice status="warning" title="Sent. The chain is expected to stop at the next block.">
                    {`The confirmation may never arrive because the nodes stop. Transaction ${details?.txHash ?? ''}`}
                </Notice>
            ) : (
                <Notice status="warning" title="Sent, but not confirmed in time.">
                    {`It may still land: check transaction ${details?.txHash ?? ''} on the explorer before sending it again.`}
                </Notice>
            );
        default:
            return <Notice status="danger" title="The chain refused it.">{reason}</Notice>;
    }
}

export interface ReviewCardProps {
    msg: EncodeObject;
    resolve?: DenomResolver;
    onCancel: () => void;
    /** The chain accepted the message: re-read the state. */
    onDone: () => void;
}

export function ReviewCard({msg, resolve, onCancel, onDone}: ReviewCardProps) {
    const {tx, progressTrack} = useBZETx();
    const [outcome, setOutcome] = useState<Outcome>({kind: 'idle'});
    const review = reviewMsg(msg, resolve);

    const sign = async () => {
        setOutcome({kind: 'signing'});
        // filled by the callbacks during the await
        const seen: {failure?: Outcome; hash?: string} = {};
        const ok = await tx([msg], {
            ...GUARDIAN_TX_OPTIONS,
            onBroadcast: (hash) => {
                seen.hash = hash;
            },
            onFailure: (reason, details) => {
                seen.failure = {kind: 'failed', reason, details};
            },
        });
        if (ok) {
            setOutcome({kind: 'done', txHash: seen.hash});
            onDone();
            return;
        }
        setOutcome(seen.failure ?? {kind: 'failed', reason: 'The transaction did not go through.'});
    };

    const busy = outcome.kind === 'signing';

    return (
        <Box mt="14px" p="14px" borderWidth="1px" borderColor="hg.divider" borderRadius="12px" bg="hg.inset" data-testid="guardian-review">
            <chakra.p m="0" fontWeight="700" data-testid="guardian-review-sentence">{review.sentence}</chakra.p>
            {review.details.map((d) => (
                <chakra.p key={d} m="4px 0 0" fontSize="14px" color="fg.muted">{d}</chakra.p>
            ))}
            <chakra.p m="10px 0 4px" fontSize="12px" fontWeight="600" color="hg.text.faint">Message</chakra.p>
            <chakra.pre
                m="0" p="10px" fontSize="12px" borderRadius="8px" bg="bg" overflowX="auto" whiteSpace="pre-wrap" wordBreak="break-all"
                data-testid="guardian-review-json"
            >
                {JSON.stringify({'@type': review.typeUrl, ...review.json}, null, 2)}
            </chakra.pre>
            <Box mt="10px">
                <Notice status="warning">
                    {isHalt(msg)
                        ? 'This cannot be undone by any message. Only a new binary with a handler for the halt, or every validator skipping the height, restarts the chain.'
                        : 'Undoing this needs a governance vote: the guardian can only stop things, never restart them.'}
                </Notice>
            </Box>
            {outcome.kind === 'failed' && (
                <Box mt="10px"><FailureNotice msg={msg} reason={outcome.reason} details={outcome.details} /></Box>
            )}
            {outcome.kind === 'done' ? (
                <Box mt="10px">
                    <Notice status="success" title="Done. The chain accepted it.">
                        {`${outcome.txHash ? `Transaction ${outcome.txHash}. ` : ''}The state above can take up to a minute to show it.`}
                    </Notice>
                    <Button mt="10px" variant={hgVariant('secondary')} onClick={onCancel}>Close</Button>
                </Box>
            ) : (
                <>
                    <Flex mt="12px" gap="10px" wrap="wrap" align="center">
                        <Button variant={hgVariant(isHalt(msg) ? 'danger' : 'primary')} onClick={sign} loading={busy} disabled={busy}>
                            Simulate and sign
                        </Button>
                        <Button variant={hgVariant('secondary')} onClick={onCancel} disabled={busy}>Back</Button>
                        {busy && progressTrack && <chakra.span fontSize="13px" color="fg.muted">{progressTrack}</chakra.span>}
                    </Flex>
                    <chakra.p m="8px 0 0" fontSize="12px" color="hg.text.faint">
                        The transaction is simulated first and signed in direct mode, one action per transaction.
                    </chakra.p>
                </>
            )}
        </Box>
    );
}
