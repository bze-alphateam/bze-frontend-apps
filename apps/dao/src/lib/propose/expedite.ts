import type {Dao} from '@bze/bze-ui-kit';
import {secondsOf} from '../dao-rules';
import {formatDuration, formatRatio} from '../format';

/**
 * What the expedited switch means, one short line per rule, in the DAO's own numbers. A stakers' DAO cannot
 * settle early during its first `min_expedite_delay`, so an expedited vote that ends before it never settles early:
 * the normal bars decide it, and the expedited ones are not shown. A member list has no such delay. A duration
 * that cannot be read has no line.
 */
export function expeditedLines(dao: Pick<Dao, 'type' | 'config'>, minExpediteDelay: string): string[] {
    const c = dao.config;
    const seconds = secondsOf(c.expedited_period);
    const stake = dao.type === 'DAO_TYPE_STAKE';
    const delay = stake ? secondsOf(minExpediteDelay) : null;
    const lines = seconds === null ? [] : [`Voting time: ${formatDuration(seconds)}`];

    if (seconds !== null && delay !== null && seconds < delay) {
        return [...lines, "Can't settle early: the normal turnout and yes apply"];
    }

    lines.push(
        `Turnout: ${formatRatio(c.expedite_quorum)}`,
        `Yes: more than ${formatRatio(c.expedite_threshold)} of all ${stake ? 'voting power' : 'members'}`,
    );
    if (delay !== null && delay > 0) lines.push(`Earliest settle: ${formatDuration(delay)} after submission`);
    return lines;
}
