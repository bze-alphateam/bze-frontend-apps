import {getFactoryDenomAuthority} from "@bze/bze-ui-kit";

type Authority = Awaited<ReturnType<typeof getFactoryDenomAuthority>>;

const pending = new Map<string, Promise<Authority>>();

/**
 * The tokenfactory authority of `denom`, undefined when the read failed. Callers asking while a read
 * of the denom is on its way share it, so the parts of a token page mounting together make one
 * request. Nothing is kept after the answer.
 */
export function readDenomAuthority(denom: string): Promise<Authority> {
    const running = pending.get(denom);
    if (running) return running;

    const read = getFactoryDenomAuthority(denom);
    pending.set(denom, read);
    const done = () => {
        // a read forgotten meanwhile must not drop the one that replaced it
        if (pending.get(denom) === read) pending.delete(denom);
    };
    read.then(done, done);

    return read;
}

/** Makes the next read of `denom` ask the chain, not join one that may have started before a transaction. */
export function forgetPendingDenomAuthority(denom: string): void {
    pending.delete(denom);
}
