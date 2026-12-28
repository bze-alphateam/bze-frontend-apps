import type {Dao} from '@bze/bze-ui-kit';
import {canSettleEarly, secondsOf, SETTLES_EARLY_WHEN} from '../dao-rules';
import {formatDuration, formatRatio} from '../format';

export interface ExpeditedLine {
    text: string;
    /** A small line about the ones after it, not a rule itself. */
    caption?: true;
}

/**
 * What the expedited switch means, one short line per rule, in the DAO's own numbers. The expedited bars only decide
 * an early settle, so a caption says that above them; a vote that can never settle early (`canSettleEarly`) is decided by
 * the normal bars, and the expedited ones are not shown. A duration that cannot be read has no line.
 */
export function expeditedLines(dao: Pick<Dao, 'type' | 'config'>, minExpediteDelay: string): ExpeditedLine[] {
    const c = dao.config;
    const seconds = secondsOf(c.expedited_period);
    const stake = dao.type === 'DAO_TYPE_STAKE';
    const delay = stake ? secondsOf(minExpediteDelay) : null;
    const lines: ExpeditedLine[] = seconds === null ? [] : [{text: `Voting time: ${formatDuration(seconds)}`}];

    if (!canSettleEarly(dao.type, c, minExpediteDelay)) {
        return [...lines, {text: "Can't settle early: the normal turnout and yes apply"}];
    }

    lines.push(
        {text: SETTLES_EARLY_WHEN, caption: true},
        {text: `Turnout: ${formatRatio(c.expedite_quorum)}`},
        {text: `Yes: more than ${formatRatio(c.expedite_threshold)} of all ${stake ? 'voting power' : 'members'}`},
    );
    if (delay !== null && delay > 0) lines.push({text: `Earliest settle: ${formatDuration(delay)} after submission`});
    return lines;
}

/** The same lines as one text, for the switch's description. */
export const expeditedText = (lines: ExpeditedLine[]): string => lines.map((l) => `${l.text}${l.caption ? ':' : '.'}`).join(' ');
