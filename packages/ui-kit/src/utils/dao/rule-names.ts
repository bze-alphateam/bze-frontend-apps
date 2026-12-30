/** The names of the voting rules, the same everywhere: the rules form, the DAO page, the tally and the messages about them. */
export const DAO_RULE_NAMES = {
    turnout: 'Turnout',
    yes: 'Yes',
    votingTime: 'Voting time',
    expeditedVotingTime: 'Expedited voting time',
} as const;

/** A rule's name in a sentence of its own, by its config field: "Expedited" in front where the form says it in a heading. */
export const DAO_RULE_SENTENCE_NAMES = {
    min_quorum: DAO_RULE_NAMES.turnout,
    threshold: DAO_RULE_NAMES.yes,
    voting_period: DAO_RULE_NAMES.votingTime,
    expedited_period: DAO_RULE_NAMES.expeditedVotingTime,
    expedite_quorum: `Expedited ${DAO_RULE_NAMES.turnout.toLowerCase()}`,
    expedite_threshold: `Expedited ${DAO_RULE_NAMES.yes.toLowerCase()}`,
} as const;
