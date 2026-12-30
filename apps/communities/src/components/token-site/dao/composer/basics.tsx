'use client';

import React from "react";
import {Flex} from "@chakra-ui/react";
import {
    CANT_SETTLE_EARLY, canSettleEarly, type Dao, type DaoParams, formatDaoDuration, formatRatio, type ProposalComposer, secondsOf, textCount,
} from "@bze/bze-ui-kit";

import {FilterSwitch} from "../list-parts";
import {Muted} from "../bits";
import {AreaField, TextField} from "./fields";
import {Tip} from "./kit-colors";

/** What an expedited vote is in this DAO, in one or two sentences. */
export function expeditedTip({type, config}: Pick<Dao, "type" | "config">, minExpediteDelay: string): string {
    const [short, normal] = [config.expedited_period, config.voting_period].map(secondsOf);
    const time = short === null ? [] : [`Votes for ${formatDaoDuration(short)}${normal === null ? "" : ` instead of ${formatDaoDuration(normal)}`}.`];
    if (!canSettleEarly(type, config, minExpediteDelay)) return [...time, `${CANT_SETTLE_EARLY}.`].join(" ");

    const all = type === "DAO_TYPE_STAKE" ? "all voting power" : "all members";
    const delay = type === "DAO_TYPE_STAKE" ? secondsOf(minExpediteDelay) : null;
    return [
        ...time,
        `Can settle early with ${formatRatio(config.expedite_quorum)} turnout and more than ${formatRatio(config.expedite_threshold)} of ${all} saying yes.`,
        ...(delay ? [`Never in the first ${formatDaoDuration(delay)}.`] : []),
    ].join(" ");
}

type BasicsProps = Pick<ProposalComposer, "title" | "setTitle" | "summary" | "setSummary" | "expedited" | "setExpedited"> & {
    dao: Pick<Dao, "type" | "config">;
    params: DaoParams;
};

/** The proposal's title and summary, and whether its vote is an expedited one. */
export function Basics({dao, params, title, setTitle, summary, setSummary, expedited, setExpedited}: BasicsProps) {
    const titleCount = textCount(title, Number(params.max_title_len));
    const maxSummary = Number(params.max_summary_len);
    const summaryCount = textCount(summary, maxSummary);

    return (
        <>
            <TextField
                label="Title"
                placeholder="What are you proposing?"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                hint={titleCount.text}
                over={titleCount.over}
            />
            {maxSummary > 0 && (
                <AreaField
                    label="Summary"
                    placeholder="Why, and what happens next."
                    rows={5}
                    value={summary}
                    onChange={(event) => setSummary(event.target.value)}
                    hint={summaryCount.text}
                    over={summaryCount.over}
                />
            )}
            {dao.config.allow_expedite ? (
                <Flex align="center" gap="6px" fontWeight={700}>
                    <FilterSwitch label="Expedited" checked={expedited} onChange={setExpedited}/>
                    <Tip label="About expedited proposals" align="center">{expeditedTip(dao, params.min_expedite_delay)}</Tip>
                </Flex>
            ) : <Muted>{"This DAO doesn't allow expedited proposals."}</Muted>}
        </>
    );
}
