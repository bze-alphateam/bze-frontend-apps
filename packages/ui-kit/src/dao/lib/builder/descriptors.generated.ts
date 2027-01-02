// Generated from the installed @bze/bzejs by scripts/msg-descriptors.ts: do not edit by hand.
// Regenerate with `pnpm --filter @bze/bze-ui-kit gen:msg-descriptors` after a bzejs upgrade or a new registered message type.
import type {DescriptorTable} from './descriptor-types';

export const MSG_DESCRIPTORS: DescriptorTable = {
  "bzejs": "4.1.0",
  "types": {
    "/bze.tradebin.MsgCreateMarket": "bze.tradebin.MsgCreateMarket",
    "/bze.tradebin.MsgCreateOrder": "bze.tradebin.MsgCreateOrder",
    "/bze.tradebin.MsgCancelOrder": "bze.tradebin.MsgCancelOrder",
    "/bze.tradebin.MsgFillOrders": "bze.tradebin.MsgFillOrders",
    "/bze.tradebin.MsgCreateLiquidityPool": "bze.tradebin.MsgCreateLiquidityPool",
    "/bze.tradebin.MsgAddLiquidity": "bze.tradebin.MsgAddLiquidity",
    "/bze.tradebin.MsgRemoveLiquidity": "bze.tradebin.MsgRemoveLiquidity",
    "/bze.tradebin.MsgMultiSwap": "bze.tradebin.MsgMultiSwap",
    "/bze.tradebin.MsgUnhaltDenoms": "bze.tradebin.MsgUnhaltDenoms",
    "/bze.rewards.MsgCreateStakingReward": "bze.rewards.MsgCreateStakingReward",
    "/bze.rewards.MsgUpdateStakingReward": "bze.rewards.MsgUpdateStakingReward",
    "/bze.rewards.MsgJoinStaking": "bze.rewards.MsgJoinStaking",
    "/bze.rewards.MsgExitStaking": "bze.rewards.MsgExitStaking",
    "/bze.rewards.MsgClaimStakingRewards": "bze.rewards.MsgClaimStakingRewards",
    "/bze.rewards.MsgCreateTradingReward": "bze.rewards.MsgCreateTradingReward",
    "/bze.rewards.MsgActivateTradingReward": "bze.rewards.MsgActivateTradingReward",
    "/bze.rewards.MsgDeleteStakingReward": "bze.rewards.MsgDeleteStakingReward",
    "/bze.rewards.MsgCreateDenomReward": "bze.rewards.MsgCreateDenomReward",
    "/bze.rewards.MsgCreateDenomRewardSchedule": "bze.rewards.MsgCreateDenomRewardSchedule",
    "/bze.rewards.MsgUpdateDenomRewardSchedule": "bze.rewards.MsgUpdateDenomRewardSchedule",
    "/bze.rewards.MsgDistributeDenomRewards": "bze.rewards.MsgDistributeDenomRewards",
    "/bze.rewards.MsgJoinDenomReward": "bze.rewards.MsgJoinDenomReward",
    "/bze.rewards.MsgClaimDenomRewards": "bze.rewards.MsgClaimDenomRewards",
    "/bze.rewards.MsgExitDenomReward": "bze.rewards.MsgExitDenomReward",
    "/bze.rewards.MsgUpdateParams": "bze.rewards.MsgUpdateParams",
    "/bze.burner.MsgFundBurner": "bze.burner.MsgFundBurner",
    "/bze.burner.MsgStartRaffle": "bze.burner.MsgStartRaffle",
    "/bze.burner.MsgJoinRaffle": "bze.burner.MsgJoinRaffle",
    "/bze.tokenfactory.MsgCreateDenom": "bze.tokenfactory.MsgCreateDenom",
    "/bze.tokenfactory.MsgMint": "bze.tokenfactory.MsgMint",
    "/bze.tokenfactory.MsgBurn": "bze.tokenfactory.MsgBurn",
    "/bze.tokenfactory.MsgChangeAdmin": "bze.tokenfactory.MsgChangeAdmin",
    "/bze.tokenfactory.MsgSetDenomMetadata": "bze.tokenfactory.MsgSetDenomMetadata",
    "/bze.tokenfactory.MsgSetDenomBranding": "bze.tokenfactory.MsgSetDenomBranding",
    "/bze.tokenfactory.MsgSetDenomConfig": "bze.tokenfactory.MsgSetDenomConfig",
    "/bze.tokenfactory.MsgDisableMinting": "bze.tokenfactory.MsgDisableMinting",
    "/bze.rewards.MsgDistributeStakingRewards": "bze.rewards.MsgDistributeStakingRewards",
    "/bze.cointrunk.MsgAddArticle": "bze.cointrunk.MsgAddArticle",
    "/bze.cointrunk.MsgPayPublisherRespect": "bze.cointrunk.MsgPayPublisherRespect",
    "/bze.cointrunk.MsgAcceptDomain": "bze.cointrunk.MsgAcceptDomain",
    "/bze.cointrunk.MsgSavePublisher": "bze.cointrunk.MsgSavePublisher",
    "/bze.dao.MsgCreateDao": "bze.dao.MsgCreateDao",
    "/bze.dao.MsgAdminExecute": "bze.dao.MsgAdminExecute",
    "/bze.dao.MsgNominateAdmin": "bze.dao.MsgNominateAdmin",
    "/bze.dao.MsgAcceptAdminNomination": "bze.dao.MsgAcceptAdminNomination",
    "/bze.dao.MsgWithdrawAdminNomination": "bze.dao.MsgWithdrawAdminNomination",
    "/bze.dao.MsgSubmitProposal": "bze.dao.MsgSubmitProposal",
    "/bze.dao.MsgVote": "bze.dao.MsgVote",
    "/bze.dao.MsgCancelProposal": "bze.dao.MsgCancelProposal",
    "/bze.dao.MsgSettleProposal": "bze.dao.MsgSettleProposal",
    "/bze.dao.MsgCleanupProposal": "bze.dao.MsgCleanupProposal",
    "/bze.dao.MsgUpdateDaoConfig": "bze.dao.MsgUpdateDaoConfig",
    "/bze.dao.MsgUpdateMetadata": "bze.dao.MsgUpdateMetadata",
    "/bze.dao.MsgUpdateElectorate": "bze.dao.MsgUpdateElectorate",
    "/bze.dao.MsgUpdateMembers": "bze.dao.MsgUpdateMembers",
    "/bze.guardian.v1.MsgTightenRateLimit": "bze.guardian.v1.MsgTightenRateLimit",
    "/bze.guardian.v1.MsgBlockDenom": "bze.guardian.v1.MsgBlockDenom",
    "/bze.guardian.v1.MsgDisableMessages": "bze.guardian.v1.MsgDisableMessages",
    "/bze.guardian.v1.MsgHaltTradingDenoms": "bze.guardian.v1.MsgHaltTradingDenoms",
    "/bze.guardian.v1.MsgHaltChain": "bze.guardian.v1.MsgHaltChain",
    "/bze.guardian.v1.MsgPauseAutomation": "bze.guardian.v1.MsgPauseAutomation",
    "/bze.guardian.v1.MsgCloseChannel": "bze.guardian.v1.MsgCloseChannel",
    "/bze.guardian.v1.MsgUnblockDenom": "bze.guardian.v1.MsgUnblockDenom",
    "/bze.guardian.v1.MsgResumeAutomation": "bze.guardian.v1.MsgResumeAutomation",
    "/bze.guardian.v1.MsgReopenChannel": "bze.guardian.v1.MsgReopenChannel",
    "/bze.guardian.v1.MsgUpdateParams": "bze.guardian.v1.MsgUpdateParams",
    "/cosmos.bank.v1beta1.MsgSend": "cosmos.bank.v1beta1.MsgSend",
    "/cosmos.bank.v1beta1.MsgMultiSend": "cosmos.bank.v1beta1.MsgMultiSend",
    "/cosmos.staking.v1beta1.MsgDelegate": "cosmos.staking.v1beta1.MsgDelegate",
    "/cosmos.staking.v1beta1.MsgUndelegate": "cosmos.staking.v1beta1.MsgUndelegate",
    "/cosmos.staking.v1beta1.MsgBeginRedelegate": "cosmos.staking.v1beta1.MsgBeginRedelegate",
    "/cosmos.staking.v1beta1.MsgCancelUnbondingDelegation": "cosmos.staking.v1beta1.MsgCancelUnbondingDelegation",
    "/cosmos.distribution.v1beta1.MsgSetWithdrawAddress": "cosmos.distribution.v1beta1.MsgSetWithdrawAddress",
    "/cosmos.distribution.v1beta1.MsgWithdrawDelegatorReward": "cosmos.distribution.v1beta1.MsgWithdrawDelegatorReward",
    "/cosmos.distribution.v1beta1.MsgWithdrawValidatorCommission": "cosmos.distribution.v1beta1.MsgWithdrawValidatorCommission",
    "/cosmos.distribution.v1beta1.MsgFundCommunityPool": "cosmos.distribution.v1beta1.MsgFundCommunityPool",
    "/cosmos.gov.v1.MsgSubmitProposal": "cosmos.gov.v1.MsgSubmitProposal",
    "/cosmos.gov.v1.MsgVote": "cosmos.gov.v1.MsgVote",
    "/cosmos.gov.v1.MsgVoteWeighted": "cosmos.gov.v1.MsgVoteWeighted",
    "/cosmos.gov.v1.MsgDeposit": "cosmos.gov.v1.MsgDeposit",
    "/cosmos.gov.v1.MsgCancelProposal": "cosmos.gov.v1.MsgCancelProposal",
    "/cosmos.authz.v1beta1.MsgGrant": "cosmos.authz.v1beta1.MsgGrant",
    "/cosmos.authz.v1beta1.MsgExec": "cosmos.authz.v1beta1.MsgExec",
    "/cosmos.authz.v1beta1.MsgRevoke": "cosmos.authz.v1beta1.MsgRevoke",
    "/cosmos.feegrant.v1beta1.MsgGrantAllowance": "cosmos.feegrant.v1beta1.MsgGrantAllowance",
    "/cosmos.feegrant.v1beta1.MsgRevokeAllowance": "cosmos.feegrant.v1beta1.MsgRevokeAllowance",
    "/ibc.applications.transfer.v1.MsgTransfer": "ibc.applications.transfer.v1.MsgTransfer",
    "/cosmos.circuit.v1.MsgResetCircuitBreaker": "cosmos.circuit.v1.MsgResetCircuitBreaker",
    "/ratelimit.v1.MsgUpdateRateLimit": "ratelimit.v1.MsgUpdateRateLimit"
  },
  "messages": {
    "bze.burner.MsgFundBurner": {
      "fields": [
        {
          "name": "creator",
          "kind": "string"
        },
        {
          "name": "amount",
          "kind": "string"
        }
      ],
      "amino": "bze/x/burner/MsgFundBurner"
    },
    "bze.burner.MsgJoinRaffle": {
      "fields": [
        {
          "name": "creator",
          "kind": "string"
        },
        {
          "name": "denom",
          "kind": "string"
        },
        {
          "name": "tickets",
          "kind": "uint64"
        }
      ],
      "amino": "bze/x/burner/MsgJoinRaffle"
    },
    "bze.burner.MsgStartRaffle": {
      "fields": [
        {
          "name": "creator",
          "kind": "string"
        },
        {
          "name": "pot",
          "kind": "string"
        },
        {
          "name": "duration",
          "kind": "string"
        },
        {
          "name": "chances",
          "kind": "string"
        },
        {
          "name": "ratio",
          "kind": "string"
        },
        {
          "name": "ticket_price",
          "kind": "string"
        },
        {
          "name": "denom",
          "kind": "string"
        }
      ],
      "amino": "bze/x/burner/MsgStartRaffle"
    },
    "bze.cointrunk.MsgAcceptDomain": {
      "fields": [
        {
          "name": "authority",
          "kind": "string"
        },
        {
          "name": "domain",
          "kind": "string"
        },
        {
          "name": "active",
          "kind": "bool"
        }
      ],
      "amino": "bze/x/cointrunk/MsgAcceptDomain"
    },
    "bze.cointrunk.MsgAddArticle": {
      "fields": [
        {
          "name": "publisher",
          "kind": "string"
        },
        {
          "name": "title",
          "kind": "string"
        },
        {
          "name": "url",
          "kind": "string"
        },
        {
          "name": "picture",
          "kind": "string"
        }
      ],
      "amino": "bze/x/cointrunk/MsgAddArticle"
    },
    "bze.cointrunk.MsgPayPublisherRespect": {
      "fields": [
        {
          "name": "creator",
          "kind": "string"
        },
        {
          "name": "address",
          "kind": "string"
        },
        {
          "name": "amount",
          "kind": "string"
        }
      ],
      "amino": "bze/x/cointrunk/MsgPayPublisherRespect"
    },
    "bze.cointrunk.MsgSavePublisher": {
      "fields": [
        {
          "name": "authority",
          "kind": "string"
        },
        {
          "name": "name",
          "kind": "string"
        },
        {
          "name": "address",
          "kind": "string"
        },
        {
          "name": "active",
          "kind": "bool"
        }
      ],
      "amino": "bze/x/cointrunk/MsgSavePublisher"
    },
    "bze.dao.DaoConfig": {
      "fields": [
        {
          "name": "min_quorum",
          "kind": "decimal",
          "doc": "min_quorum is the share of the electorate that must vote, in (0, 1]."
        },
        {
          "name": "threshold",
          "kind": "decimal",
          "doc": "threshold is the share of yes votes the outcome must exceed to pass, in (0, 1)."
        },
        {
          "name": "voting_period",
          "kind": "duration",
          "doc": "voting_period is how long a normal proposal stays open."
        },
        {
          "name": "allow_expedite",
          "kind": "bool",
          "doc": "allow_expedite enables expedited proposals."
        },
        {
          "name": "expedited_period",
          "kind": "duration",
          "doc": "expedited_period is how long an expedited proposal stays open; never longer than voting_period."
        },
        {
          "name": "expedite_quorum",
          "kind": "decimal",
          "doc": "expedite_quorum is the quorum of an expedited proposal, at least min_quorum."
        },
        {
          "name": "expedite_threshold",
          "kind": "decimal",
          "doc": "expedite_threshold is the threshold of an expedited proposal, in (0, 1) and at least threshold; its base is the full denominator."
        },
        {
          "name": "open_submission",
          "kind": "bool",
          "doc": "open_submission lets anyone submit proposals; false (default) = members only."
        },
        {
          "name": "proposal_cost",
          "kind": "message",
          "ref": "cosmos.base.v1beta1.Coin",
          "doc": "proposal_cost is an optional non-refundable fee to submit a proposal."
        },
        {
          "name": "proposal_deposit",
          "kind": "message",
          "ref": "cosmos.base.v1beta1.Coin",
          "doc": "proposal_deposit is an optional deposit locked while a proposal is open."
        },
        {
          "name": "deposit_refund_policy",
          "kind": "enum",
          "ref": "bze.dao.DepositRefundPolicy",
          "doc": "deposit_refund_policy decides when the deposit is refunded."
        },
        {
          "name": "cost_destination",
          "kind": "enum",
          "ref": "bze.dao.FundsDestination",
          "doc": "cost_destination is where proposal costs go."
        },
        {
          "name": "kept_deposit_destination",
          "kind": "enum",
          "ref": "bze.dao.FundsDestination",
          "doc": "kept_deposit_destination is where kept deposits go."
        }
      ],
      "amino": "/bze.dao.DaoConfig"
    },
    "bze.dao.MsgAcceptAdminNomination": {
      "fields": [
        {
          "name": "nominee",
          "kind": "string",
          "doc": "nominee must be the DAO's pending admin; a DAO accepts through its own proposal or admin."
        },
        {
          "name": "dao_id",
          "kind": "uint64"
        }
      ],
      "amino": "bze/x/dao/MsgAcceptAdminNomination"
    },
    "bze.dao.MsgAdminExecute": {
      "fields": [
        {
          "name": "admin",
          "kind": "string",
          "doc": "admin must be the DAO's admin at execution time; a self-owned DAO has none."
        },
        {
          "name": "dao_id",
          "kind": "uint64"
        },
        {
          "name": "msgs",
          "kind": "any",
          "repeated": true,
          "doc": "msgs run in order as the DAO; any failure reverts the whole transaction."
        }
      ],
      "amino": "bze/x/dao/MsgAdminExecute"
    },
    "bze.dao.MsgCancelProposal": {
      "fields": [
        {
          "name": "proposer",
          "kind": "string"
        },
        {
          "name": "proposal_id",
          "kind": "uint64"
        }
      ],
      "amino": "bze/x/dao/MsgCancelProposal"
    },
    "bze.dao.MsgCleanupProposal": {
      "fields": [
        {
          "name": "sender",
          "kind": "string"
        },
        {
          "name": "proposal_id",
          "kind": "uint64"
        },
        {
          "name": "limit",
          "kind": "uint64",
          "doc": "limit caps the ballots deleted by this message; 0 or anything above the cleanup_batch_size param means cleanup_batch_size."
        }
      ],
      "amino": "bze/x/dao/MsgCleanupProposal"
    },
    "bze.dao.MsgCreateDao": {
      "fields": [
        {
          "name": "creator",
          "kind": "string",
          "doc": "creator pays the creation fee."
        },
        {
          "name": "admin",
          "kind": "string",
          "doc": "admin is optional; empty makes the DAO self-owned (admin = the DAO address)."
        },
        {
          "name": "type",
          "kind": "enum",
          "ref": "bze.dao.DaoType"
        },
        {
          "name": "name",
          "kind": "string"
        },
        {
          "name": "description",
          "kind": "string"
        },
        {
          "name": "config",
          "kind": "message",
          "ref": "bze.dao.DaoConfig",
          "required": true
        },
        {
          "name": "members",
          "kind": "string",
          "repeated": true,
          "doc": "members is the electorate of a DAO_TYPE_STATIC_LIST DAO."
        },
        {
          "name": "electorate",
          "kind": "message",
          "ref": "bze.dao.StakeElectorate",
          "doc": "electorate is the electorate of a DAO_TYPE_STAKE DAO."
        }
      ],
      "amino": "bze/x/dao/MsgCreateDao"
    },
    "bze.dao.MsgNominateAdmin": {
      "fields": [
        {
          "name": "authority",
          "kind": "string",
          "doc": "authority must be the DAO's current admin (the DAO itself when self-owned)."
        },
        {
          "name": "dao_id",
          "kind": "uint64"
        },
        {
          "name": "nominee",
          "kind": "string",
          "doc": "nominee becomes the pending admin; empty makes the DAO self-owned at once."
        }
      ],
      "amino": "bze/x/dao/MsgNominateAdmin"
    },
    "bze.dao.MsgSettleProposal": {
      "fields": [
        {
          "name": "sender",
          "kind": "string"
        },
        {
          "name": "proposal_id",
          "kind": "uint64"
        }
      ],
      "amino": "bze/x/dao/MsgSettleProposal"
    },
    "bze.dao.MsgSubmitProposal": {
      "fields": [
        {
          "name": "proposer",
          "kind": "string",
          "doc": "proposer must be a voter of the DAO, unless the DAO has open submission; the DAO account itself can always propose."
        },
        {
          "name": "dao_id",
          "kind": "uint64"
        },
        {
          "name": "title",
          "kind": "string"
        },
        {
          "name": "summary",
          "kind": "string"
        },
        {
          "name": "msgs",
          "kind": "any",
          "repeated": true,
          "doc": "msgs run as the DAO if the proposal passes; each must be signed by the DAO only."
        },
        {
          "name": "expedited",
          "kind": "bool",
          "doc": "expedited asks for the shorter expedited voting period."
        }
      ],
      "amino": "bze/x/dao/MsgSubmitProposal"
    },
    "bze.dao.MsgUpdateDaoConfig": {
      "fields": [
        {
          "name": "authority",
          "kind": "string",
          "doc": "authority must be the DAO's own address, never its admin directly."
        },
        {
          "name": "dao_id",
          "kind": "uint64"
        },
        {
          "name": "config",
          "kind": "message",
          "ref": "bze.dao.DaoConfig",
          "required": true,
          "doc": "config replaces the DAO's whole config; it is validated as in MsgCreateDao."
        }
      ],
      "amino": "bze/x/dao/MsgUpdateDaoConfig"
    },
    "bze.dao.MsgUpdateElectorate": {
      "fields": [
        {
          "name": "authority",
          "kind": "string",
          "doc": "authority must be the DAO's own address, never its admin directly."
        },
        {
          "name": "dao_id",
          "kind": "uint64"
        },
        {
          "name": "electorate",
          "kind": "message",
          "ref": "bze.dao.StakeElectorate",
          "doc": "electorate is the whole new source list; an empty one removes every source."
        }
      ],
      "amino": "bze/x/dao/MsgUpdateElectorate"
    },
    "bze.dao.MsgUpdateMembers": {
      "fields": [
        {
          "name": "authority",
          "kind": "string",
          "doc": "authority must be the DAO's own address, never its admin directly."
        },
        {
          "name": "dao_id",
          "kind": "uint64"
        },
        {
          "name": "add",
          "kind": "string",
          "repeated": true,
          "doc": "add lists the new members; none may already be a member."
        },
        {
          "name": "remove",
          "kind": "string",
          "repeated": true,
          "doc": "remove lists the members to drop; each must be a current member."
        }
      ],
      "amino": "bze/x/dao/MsgUpdateMembers"
    },
    "bze.dao.MsgUpdateMetadata": {
      "fields": [
        {
          "name": "authority",
          "kind": "string",
          "doc": "authority must be the DAO's own address, never its admin directly."
        },
        {
          "name": "dao_id",
          "kind": "uint64"
        },
        {
          "name": "name",
          "kind": "string",
          "doc": "name and description both replace the stored values, as in MsgCreateDao."
        },
        {
          "name": "description",
          "kind": "string"
        }
      ],
      "amino": "bze/x/dao/MsgUpdateMetadata"
    },
    "bze.dao.MsgVote": {
      "fields": [
        {
          "name": "voter",
          "kind": "string"
        },
        {
          "name": "proposal_id",
          "kind": "uint64"
        },
        {
          "name": "option",
          "kind": "enum",
          "ref": "bze.dao.VoteOption"
        }
      ],
      "amino": "bze/x/dao/MsgVote"
    },
    "bze.dao.MsgWithdrawAdminNomination": {
      "fields": [
        {
          "name": "authority",
          "kind": "string",
          "doc": "authority must be the DAO's current admin (the DAO itself when self-owned)."
        },
        {
          "name": "dao_id",
          "kind": "uint64"
        }
      ],
      "amino": "bze/x/dao/MsgWithdrawAdminNomination"
    },
    "bze.dao.StakeElectorate": {
      "fields": [
        {
          "name": "sr_ids",
          "kind": "string",
          "repeated": true,
          "doc": "sr_ids are the staking reward ids, at most max_sr_per_dao."
        },
        {
          "name": "dr_denom",
          "kind": "string",
          "doc": "dr_denom optionally names one Denom Reward by its staking denom."
        }
      ],
      "amino": "/bze.dao.StakeElectorate"
    },
    "bze.guardian.v1.MsgBlockDenom": {
      "fields": [
        {
          "name": "signer",
          "kind": "string",
          "doc": "signer is the guardian or the governance authority."
        },
        {
          "name": "denom",
          "kind": "string",
          "doc": "denom to block, as it appears on BZE."
        }
      ],
      "amino": "bze/x/guardian/MsgBlockDenom"
    },
    "bze.guardian.v1.MsgCloseChannel": {
      "fields": [
        {
          "name": "signer",
          "kind": "string",
          "doc": "signer is the guardian or the governance authority."
        },
        {
          "name": "channel_id",
          "kind": "string",
          "doc": "channel_id of an existing transfer channel, on the BZE side."
        }
      ],
      "amino": "bze/x/guardian/MsgCloseChannel"
    },
    "bze.guardian.v1.MsgDisableMessages": {
      "fields": [
        {
          "name": "signer",
          "kind": "string",
          "doc": "signer is the guardian or the governance authority."
        },
        {
          "name": "msg_type_urls",
          "kind": "string",
          "repeated": true,
          "doc": "msg_type_urls are the type URLs to disable, e.g. /bze.tradebin.MsgMultiSwap."
        }
      ],
      "amino": "bze/x/guardian/MsgDisableMessages"
    },
    "bze.guardian.v1.MsgHaltChain": {
      "fields": [
        {
          "name": "signer",
          "kind": "string",
          "doc": "signer is the guardian or the governance authority."
        },
        {
          "name": "reason",
          "kind": "string",
          "doc": "reason is a short explanation (1 to 256 bytes), in the event only; the plan info is a fixed text."
        }
      ],
      "amino": "bze/x/guardian/MsgHaltChain"
    },
    "bze.guardian.v1.MsgHaltTradingDenoms": {
      "fields": [
        {
          "name": "signer",
          "kind": "string",
          "doc": "signer is the guardian or the governance authority."
        },
        {
          "name": "denoms",
          "kind": "string",
          "repeated": true,
          "doc": "denoms to halt on the DEX: valid denoms, no duplicates, at most 1000, not the native denom. A denom that is already halted is left as it is."
        }
      ],
      "amino": "bze/x/guardian/MsgHaltTradingDenoms"
    },
    "bze.guardian.v1.MsgPauseAutomation": {
      "fields": [
        {
          "name": "signer",
          "kind": "string",
          "doc": "signer is the guardian or the governance authority."
        }
      ],
      "amino": "bze/x/guardian/MsgPauseAutomation"
    },
    "bze.guardian.v1.MsgReopenChannel": {
      "fields": [
        {
          "name": "authority",
          "kind": "string",
          "doc": "authority is the governance module account, the guardian cannot reopen."
        },
        {
          "name": "channel_id",
          "kind": "string",
          "doc": "channel_id of a closed transfer channel, on the BZE side."
        }
      ],
      "amino": "bze/x/guardian/MsgReopenChannel"
    },
    "bze.guardian.v1.MsgResumeAutomation": {
      "fields": [
        {
          "name": "authority",
          "kind": "string",
          "doc": "authority is the governance module account, the guardian cannot resume."
        }
      ],
      "amino": "bze/x/guardian/MsgResumeAutomation"
    },
    "bze.guardian.v1.MsgTightenRateLimit": {
      "fields": [
        {
          "name": "signer",
          "kind": "string",
          "doc": "signer is the guardian or the governance authority."
        },
        {
          "name": "denom",
          "kind": "string",
          "doc": "denom of the rate limit, as it appears on BZE."
        },
        {
          "name": "channel_id",
          "kind": "string",
          "doc": "channel_id of the rate limit, on the BZE side."
        },
        {
          "name": "max_percent_send",
          "kind": "string",
          "doc": "max_percent_send is the new outflow threshold, at most the current one."
        },
        {
          "name": "max_percent_recv",
          "kind": "string",
          "doc": "max_percent_recv is the new inflow threshold, at most the current one."
        }
      ],
      "amino": "bze/x/guardian/MsgTightenRateLimit"
    },
    "bze.guardian.v1.MsgUnblockDenom": {
      "fields": [
        {
          "name": "authority",
          "kind": "string",
          "doc": "authority is the governance module account, the guardian cannot unblock."
        },
        {
          "name": "denom",
          "kind": "string",
          "doc": "denom to unblock, as it appears on BZE."
        }
      ],
      "amino": "bze/x/guardian/MsgUnblockDenom"
    },
    "bze.guardian.v1.MsgUpdateParams": {
      "fields": [
        {
          "name": "authority",
          "kind": "string",
          "doc": "authority is the address that controls the module (defaults to x/gov unless overwritten)."
        },
        {
          "name": "params",
          "kind": "message",
          "ref": "bze.guardian.v1.Params",
          "required": true,
          "doc": "params defines the module parameters to update. NOTE: All parameters must be supplied."
        }
      ],
      "amino": "bze/x/guardian/MsgUpdateParams"
    },
    "bze.guardian.v1.Params": {
      "fields": [
        {
          "name": "guardian",
          "kind": "string",
          "doc": "guardian is the bech32 address allowed to sign the guardian messages next to the governance authority. It may be empty: then only the authority can."
        }
      ],
      "amino": "bze/x/guardian/Params"
    },
    "bze.rewards.MsgActivateTradingReward": {
      "fields": [
        {
          "name": "creator",
          "kind": "string"
        },
        {
          "name": "reward_id",
          "kind": "string"
        }
      ],
      "amino": "bze/x/rewards/MsgActivateTradingReward"
    },
    "bze.rewards.MsgClaimDenomRewards": {
      "fields": [
        {
          "name": "creator",
          "kind": "string"
        },
        {
          "name": "denom",
          "kind": "string"
        }
      ],
      "amino": "bze/x/rewards/MsgClaimDenomRewards"
    },
    "bze.rewards.MsgClaimStakingRewards": {
      "fields": [
        {
          "name": "creator",
          "kind": "string"
        },
        {
          "name": "reward_id",
          "kind": "string"
        }
      ],
      "amino": "bze/x/rewards/MsgClaimStakingRewards"
    },
    "bze.rewards.MsgCreateDenomReward": {
      "fields": [
        {
          "name": "creator",
          "kind": "string"
        },
        {
          "name": "denom",
          "kind": "string"
        }
      ],
      "amino": "bze/x/rewards/MsgCreateDenomReward"
    },
    "bze.rewards.MsgCreateDenomRewardSchedule": {
      "fields": [
        {
          "name": "creator",
          "kind": "string"
        },
        {
          "name": "denom",
          "kind": "string"
        },
        {
          "name": "prize_denom",
          "kind": "string"
        },
        {
          "name": "daily_amount",
          "kind": "string"
        },
        {
          "name": "duration",
          "kind": "string"
        }
      ],
      "amino": "bze/x/rewards/MsgCreateDenomRewardSchedule"
    },
    "bze.rewards.MsgCreateStakingReward": {
      "fields": [
        {
          "name": "creator",
          "kind": "string"
        },
        {
          "name": "prize_amount",
          "kind": "string"
        },
        {
          "name": "prize_denom",
          "kind": "string"
        },
        {
          "name": "staking_denom",
          "kind": "string"
        },
        {
          "name": "duration",
          "kind": "string"
        },
        {
          "name": "min_stake",
          "kind": "string"
        },
        {
          "name": "lock",
          "kind": "string"
        }
      ],
      "amino": "bze/x/rewards/MsgCreateStakingReward"
    },
    "bze.rewards.MsgCreateTradingReward": {
      "fields": [
        {
          "name": "creator",
          "kind": "string"
        },
        {
          "name": "prize_amount",
          "kind": "string"
        },
        {
          "name": "prize_denom",
          "kind": "string"
        },
        {
          "name": "duration",
          "kind": "string"
        },
        {
          "name": "market_id",
          "kind": "string"
        },
        {
          "name": "slots",
          "kind": "string"
        }
      ],
      "amino": "bze/x/rewards/MsgCreateTradingReward"
    },
    "bze.rewards.MsgDeleteStakingReward": {
      "fields": [
        {
          "name": "creator",
          "kind": "string"
        },
        {
          "name": "reward_id",
          "kind": "string"
        }
      ],
      "amino": "bze/x/rewards/MsgDeleteStakingReward"
    },
    "bze.rewards.MsgDistributeDenomRewards": {
      "fields": [
        {
          "name": "creator",
          "kind": "string"
        },
        {
          "name": "denom",
          "kind": "string"
        },
        {
          "name": "prize_denom",
          "kind": "string"
        },
        {
          "name": "amount",
          "kind": "string"
        }
      ],
      "amino": "bze/x/rewards/MsgDistributeDenomRewards"
    },
    "bze.rewards.MsgDistributeStakingRewards": {
      "fields": [
        {
          "name": "creator",
          "kind": "string"
        },
        {
          "name": "reward_id",
          "kind": "string"
        },
        {
          "name": "amount",
          "kind": "string"
        }
      ],
      "amino": "bze/x/rewards/MsgDistributeStakingRewards"
    },
    "bze.rewards.MsgExitDenomReward": {
      "fields": [
        {
          "name": "creator",
          "kind": "string"
        },
        {
          "name": "denom",
          "kind": "string"
        }
      ],
      "amino": "bze/x/rewards/MsgExitDenomReward"
    },
    "bze.rewards.MsgExitStaking": {
      "fields": [
        {
          "name": "creator",
          "kind": "string"
        },
        {
          "name": "reward_id",
          "kind": "string"
        }
      ],
      "amino": "bze/x/rewards/MsgExitStaking"
    },
    "bze.rewards.MsgJoinDenomReward": {
      "fields": [
        {
          "name": "creator",
          "kind": "string"
        },
        {
          "name": "denom",
          "kind": "string"
        },
        {
          "name": "amount",
          "kind": "string"
        }
      ],
      "amino": "bze/x/rewards/MsgJoinDenomReward"
    },
    "bze.rewards.MsgJoinStaking": {
      "fields": [
        {
          "name": "creator",
          "kind": "string"
        },
        {
          "name": "reward_id",
          "kind": "string"
        },
        {
          "name": "amount",
          "kind": "string"
        }
      ],
      "amino": "bze/x/rewards/MsgJoinStaking"
    },
    "bze.rewards.MsgUpdateDenomRewardSchedule": {
      "fields": [
        {
          "name": "creator",
          "kind": "string"
        },
        {
          "name": "denom",
          "kind": "string"
        },
        {
          "name": "schedule_id",
          "kind": "string"
        },
        {
          "name": "duration",
          "kind": "string"
        }
      ],
      "amino": "bze/x/rewards/MsgUpdateDenomRewardSchedule"
    },
    "bze.rewards.MsgUpdateParams": {
      "fields": [
        {
          "name": "authority",
          "kind": "string",
          "doc": "authority is the address that controls the module (defaults to x/gov unless overwritten)."
        },
        {
          "name": "params",
          "kind": "message",
          "ref": "bze.rewards.Params",
          "required": true,
          "doc": "NOTE: All parameters must be supplied."
        }
      ],
      "amino": "bze/x/rewards/MsgUpdateParams"
    },
    "bze.rewards.MsgUpdateStakingReward": {
      "fields": [
        {
          "name": "creator",
          "kind": "string"
        },
        {
          "name": "reward_id",
          "kind": "string"
        },
        {
          "name": "duration",
          "kind": "string"
        }
      ],
      "amino": "bze/x/rewards/MsgUpdateStakingReward"
    },
    "bze.rewards.Params": {
      "fields": [
        {
          "name": "createStakingRewardFee",
          "kind": "message",
          "ref": "cosmos.base.v1beta1.Coin"
        },
        {
          "name": "createTradingRewardFee",
          "kind": "message",
          "ref": "cosmos.base.v1beta1.Coin"
        },
        {
          "name": "extraGasForExitStake",
          "kind": "uint64"
        },
        {
          "name": "createDenomRewardFee",
          "kind": "message",
          "ref": "cosmos.base.v1beta1.Coin",
          "doc": "Denom Rewards params (additive)"
        },
        {
          "name": "createDenomRewardPrizeFee",
          "kind": "message",
          "ref": "cosmos.base.v1beta1.Coin"
        },
        {
          "name": "addDenomRewardScheduleFee",
          "kind": "message",
          "ref": "cosmos.base.v1beta1.Coin"
        },
        {
          "name": "maxPrizeDenomsPerDr",
          "kind": "uint32"
        },
        {
          "name": "extraGasForDenomExit",
          "kind": "uint64"
        },
        {
          "name": "denomRewardLock",
          "kind": "uint32"
        },
        {
          "name": "denomRewardMinStake",
          "kind": "uint64"
        }
      ],
      "amino": "bze/x/rewards/Params"
    },
    "bze.tokenfactory.BrandingColors": {
      "fields": [
        {
          "name": "background",
          "kind": "string"
        },
        {
          "name": "text",
          "kind": "string"
        },
        {
          "name": "primary",
          "kind": "string"
        },
        {
          "name": "secondary",
          "kind": "string"
        }
      ],
      "amino": "/bze.tokenfactory.BrandingColors"
    },
    "bze.tokenfactory.DenomBranding": {
      "fields": [
        {
          "name": "font",
          "kind": "string"
        },
        {
          "name": "light",
          "kind": "message",
          "ref": "bze.tokenfactory.BrandingColors"
        },
        {
          "name": "dark",
          "kind": "message",
          "ref": "bze.tokenfactory.BrandingColors"
        }
      ],
      "amino": "/bze.tokenfactory.DenomBranding"
    },
    "bze.tokenfactory.MsgBurn": {
      "fields": [
        {
          "name": "creator",
          "kind": "string"
        },
        {
          "name": "coins",
          "kind": "string"
        }
      ],
      "amino": "bze/x/tokenfactory/MsgBurn"
    },
    "bze.tokenfactory.MsgChangeAdmin": {
      "fields": [
        {
          "name": "creator",
          "kind": "string"
        },
        {
          "name": "denom",
          "kind": "string"
        },
        {
          "name": "newAdmin",
          "kind": "string"
        }
      ],
      "amino": "bze/x/tokenfactory/MsgChangeAdmin"
    },
    "bze.tokenfactory.MsgCreateDenom": {
      "fields": [
        {
          "name": "creator",
          "kind": "string"
        },
        {
          "name": "subdenom",
          "kind": "string"
        }
      ],
      "amino": "bze/x/tokenfactory/MsgCreateDenom"
    },
    "bze.tokenfactory.MsgDisableMinting": {
      "fields": [
        {
          "name": "creator",
          "kind": "string"
        },
        {
          "name": "denom",
          "kind": "string"
        }
      ],
      "amino": "bze/x/tokenfactory/MsgDisableMinting"
    },
    "bze.tokenfactory.MsgMint": {
      "fields": [
        {
          "name": "creator",
          "kind": "string"
        },
        {
          "name": "coins",
          "kind": "string"
        }
      ],
      "amino": "bze/x/tokenfactory/MsgMint"
    },
    "bze.tokenfactory.MsgSetDenomBranding": {
      "fields": [
        {
          "name": "creator",
          "kind": "string"
        },
        {
          "name": "denom",
          "kind": "string"
        },
        {
          "name": "branding",
          "kind": "message",
          "ref": "bze.tokenfactory.DenomBranding",
          "doc": "branding is the full package to store. A nil/empty branding clears any stored branding for the denom."
        }
      ],
      "amino": "bze/x/tokenfactory/MsgSetDenomBranding"
    },
    "bze.tokenfactory.MsgSetDenomConfig": {
      "fields": [
        {
          "name": "creator",
          "kind": "string"
        },
        {
          "name": "denom",
          "kind": "string"
        },
        {
          "name": "community_pool",
          "kind": "string",
          "doc": "community_pool receives the token's fee coins. Empty means none."
        },
        {
          "name": "transfer_fee",
          "kind": "decimal",
          "doc": "transfer_fee is a ratio, 0 <= x <= 0.05."
        },
        {
          "name": "gas_surcharge",
          "kind": "decimal",
          "doc": "gas_surcharge is a ratio, 0 <= x <= 2."
        }
      ],
      "amino": "bze/x/tokenfactory/MsgSetDenomConfig"
    },
    "bze.tokenfactory.MsgSetDenomMetadata": {
      "fields": [
        {
          "name": "creator",
          "kind": "string"
        },
        {
          "name": "metadata",
          "kind": "message",
          "ref": "cosmos.bank.v1beta1.Metadata"
        }
      ],
      "amino": "bze/x/tokenfactory/MsgSetDenomMetadata"
    },
    "bze.tradebin.FillOrderItem": {
      "fields": [
        {
          "name": "price",
          "kind": "string"
        },
        {
          "name": "amount",
          "kind": "string"
        }
      ],
      "amino": "/bze.tradebin.FillOrderItem"
    },
    "bze.tradebin.MsgAddLiquidity": {
      "fields": [
        {
          "name": "creator",
          "kind": "string"
        },
        {
          "name": "pool_id",
          "kind": "string"
        },
        {
          "name": "base_amount",
          "kind": "string"
        },
        {
          "name": "quote_amount",
          "kind": "string"
        },
        {
          "name": "min_lp_tokens",
          "kind": "string"
        }
      ],
      "amino": "bze/x/tradebin/MsgAddLiquidity"
    },
    "bze.tradebin.MsgCancelOrder": {
      "fields": [
        {
          "name": "creator",
          "kind": "string"
        },
        {
          "name": "market_id",
          "kind": "string"
        },
        {
          "name": "order_id",
          "kind": "string"
        },
        {
          "name": "order_type",
          "kind": "string"
        }
      ],
      "amino": "bze/x/tradebin/MsgCancelOrder"
    },
    "bze.tradebin.MsgCreateLiquidityPool": {
      "fields": [
        {
          "name": "creator",
          "kind": "string"
        },
        {
          "name": "base",
          "kind": "string"
        },
        {
          "name": "quote",
          "kind": "string"
        },
        {
          "name": "fee",
          "kind": "string"
        },
        {
          "name": "fee_dest",
          "kind": "string"
        },
        {
          "name": "stable",
          "kind": "bool"
        },
        {
          "name": "initial_base",
          "kind": "string"
        },
        {
          "name": "initial_quote",
          "kind": "string"
        }
      ],
      "amino": "bze/x/tradebin/MsgCreateLiquidityPool"
    },
    "bze.tradebin.MsgCreateMarket": {
      "fields": [
        {
          "name": "creator",
          "kind": "string"
        },
        {
          "name": "base",
          "kind": "string"
        },
        {
          "name": "quote",
          "kind": "string"
        }
      ],
      "amino": "bze/x/tradebin/MsgCreateMarket"
    },
    "bze.tradebin.MsgCreateOrder": {
      "fields": [
        {
          "name": "creator",
          "kind": "string"
        },
        {
          "name": "order_type",
          "kind": "string"
        },
        {
          "name": "amount",
          "kind": "string"
        },
        {
          "name": "price",
          "kind": "string"
        },
        {
          "name": "market_id",
          "kind": "string"
        }
      ],
      "amino": "bze/x/tradebin/MsgCreateOrder"
    },
    "bze.tradebin.MsgFillOrders": {
      "fields": [
        {
          "name": "creator",
          "kind": "string"
        },
        {
          "name": "market_id",
          "kind": "string"
        },
        {
          "name": "order_type",
          "kind": "string"
        },
        {
          "name": "orders",
          "kind": "message",
          "ref": "bze.tradebin.FillOrderItem",
          "repeated": true
        }
      ],
      "amino": "bze/x/tradebin/MsgFillOrders"
    },
    "bze.tradebin.MsgMultiSwap": {
      "fields": [
        {
          "name": "creator",
          "kind": "string"
        },
        {
          "name": "routes",
          "kind": "string",
          "repeated": true
        },
        {
          "name": "input",
          "kind": "message",
          "ref": "cosmos.base.v1beta1.Coin"
        },
        {
          "name": "min_output",
          "kind": "message",
          "ref": "cosmos.base.v1beta1.Coin"
        }
      ],
      "amino": "bze/x/tradebin/MsgMultiSwap"
    },
    "bze.tradebin.MsgRemoveLiquidity": {
      "fields": [
        {
          "name": "creator",
          "kind": "string"
        },
        {
          "name": "pool_id",
          "kind": "string"
        },
        {
          "name": "lp_tokens",
          "kind": "string"
        },
        {
          "name": "min_base",
          "kind": "string"
        },
        {
          "name": "min_quote",
          "kind": "string"
        }
      ],
      "amino": "bze/x/tradebin/MsgRemoveLiquidity"
    },
    "bze.tradebin.MsgUnhaltDenoms": {
      "fields": [
        {
          "name": "authority",
          "kind": "string",
          "doc": "authority is the address that controls the module (defaults to x/gov unless overwritten)."
        },
        {
          "name": "denoms",
          "kind": "string",
          "repeated": true,
          "doc": "denoms to un-halt: valid denoms, no duplicates, at most 1000 per message."
        }
      ],
      "amino": "bze/x/tradebin/MsgUnhaltDenoms"
    },
    "cosmos.authz.v1beta1.Grant": {
      "fields": [
        {
          "name": "authorization",
          "kind": "unsupported",
          "note": "a value of one of several types (Any)"
        },
        {
          "name": "expiration",
          "kind": "timestamp",
          "doc": "time when the grant will expire and will be pruned. If null, then the grant doesn't have a time expiration (other conditions in `authorization` may apply to invalidate the grant)"
        }
      ],
      "amino": "cosmos-sdk/Grant"
    },
    "cosmos.authz.v1beta1.MsgExec": {
      "fields": [
        {
          "name": "grantee",
          "kind": "string"
        },
        {
          "name": "msgs",
          "kind": "any",
          "repeated": true,
          "doc": "Execute Msg. The x/authz will try to find a grant matching (msg.signers[0], grantee, MsgTypeURL(msg)) triple and validate it."
        }
      ],
      "amino": "cosmos-sdk/MsgExec"
    },
    "cosmos.authz.v1beta1.MsgGrant": {
      "fields": [
        {
          "name": "granter",
          "kind": "string"
        },
        {
          "name": "grantee",
          "kind": "string"
        },
        {
          "name": "grant",
          "kind": "message",
          "ref": "cosmos.authz.v1beta1.Grant",
          "required": true
        }
      ],
      "amino": "cosmos-sdk/MsgGrant"
    },
    "cosmos.authz.v1beta1.MsgRevoke": {
      "fields": [
        {
          "name": "granter",
          "kind": "string"
        },
        {
          "name": "grantee",
          "kind": "string"
        },
        {
          "name": "msg_type_url",
          "kind": "string"
        }
      ],
      "amino": "cosmos-sdk/MsgRevoke"
    },
    "cosmos.bank.v1beta1.DenomUnit": {
      "fields": [
        {
          "name": "denom",
          "kind": "string",
          "doc": "denom represents the string name of the given denom unit (e.g uatom)."
        },
        {
          "name": "exponent",
          "kind": "uint32",
          "doc": "exponent represents power of 10 exponent that one must raise the base_denom to in order to equal the given DenomUnit's denom 1 denom = 10^exponent base_denom (e.g. with a base_denom of uatom, one can…"
        },
        {
          "name": "aliases",
          "kind": "string",
          "repeated": true,
          "doc": "aliases is a list of string aliases for the given denom"
        }
      ],
      "amino": "cosmos-sdk/DenomUnit"
    },
    "cosmos.bank.v1beta1.Input": {
      "fields": [
        {
          "name": "address",
          "kind": "string"
        },
        {
          "name": "coins",
          "kind": "message",
          "ref": "cosmos.base.v1beta1.Coin",
          "repeated": true
        }
      ],
      "amino": "cosmos-sdk/Input"
    },
    "cosmos.bank.v1beta1.Metadata": {
      "fields": [
        {
          "name": "description",
          "kind": "string"
        },
        {
          "name": "denom_units",
          "kind": "message",
          "ref": "cosmos.bank.v1beta1.DenomUnit",
          "repeated": true,
          "doc": "denom_units represents the list of DenomUnit's for a given coin"
        },
        {
          "name": "base",
          "kind": "string",
          "doc": "base represents the base denom (should be the DenomUnit with exponent = 0)."
        },
        {
          "name": "display",
          "kind": "string",
          "doc": "display indicates the suggested denom that should be displayed in clients."
        },
        {
          "name": "name",
          "kind": "string",
          "doc": "name defines the name of the token (eg: Cosmos Atom)"
        },
        {
          "name": "symbol",
          "kind": "string",
          "doc": "symbol is the token symbol usually shown on exchanges (eg: ATOM). This can be the same as the display."
        },
        {
          "name": "uri",
          "kind": "string",
          "doc": "URI to a document (on or off-chain) that contains additional information. Optional."
        },
        {
          "name": "uri_hash",
          "kind": "string",
          "doc": "URIHash is a sha256 hash of a document pointed by URI. It's used to verify that the document didn't change. Optional."
        }
      ],
      "amino": "cosmos-sdk/Metadata"
    },
    "cosmos.bank.v1beta1.MsgMultiSend": {
      "fields": [
        {
          "name": "inputs",
          "kind": "message",
          "ref": "cosmos.bank.v1beta1.Input",
          "repeated": true,
          "doc": "Inputs, despite being `repeated`, only allows one sender input. This is checked in MsgMultiSend's ValidateBasic."
        },
        {
          "name": "outputs",
          "kind": "message",
          "ref": "cosmos.bank.v1beta1.Output",
          "repeated": true
        }
      ],
      "amino": "cosmos-sdk/MsgMultiSend"
    },
    "cosmos.bank.v1beta1.MsgSend": {
      "fields": [
        {
          "name": "from_address",
          "kind": "string"
        },
        {
          "name": "to_address",
          "kind": "string"
        },
        {
          "name": "amount",
          "kind": "message",
          "ref": "cosmos.base.v1beta1.Coin",
          "repeated": true
        }
      ],
      "amino": "cosmos-sdk/MsgSend"
    },
    "cosmos.bank.v1beta1.Output": {
      "fields": [
        {
          "name": "address",
          "kind": "string"
        },
        {
          "name": "coins",
          "kind": "message",
          "ref": "cosmos.base.v1beta1.Coin",
          "repeated": true
        }
      ],
      "amino": "cosmos-sdk/Output"
    },
    "cosmos.base.v1beta1.Coin": {
      "fields": [
        {
          "name": "denom",
          "kind": "string"
        },
        {
          "name": "amount",
          "kind": "string"
        }
      ],
      "amino": "cosmos-sdk/Coin"
    },
    "cosmos.circuit.v1.MsgResetCircuitBreaker": {
      "fields": [
        {
          "name": "authority",
          "kind": "string",
          "doc": "authority is the account authorized to trip or reset the circuit breaker."
        },
        {
          "name": "msg_type_urls",
          "kind": "string",
          "repeated": true,
          "doc": "msg_type_urls specifies a list of Msg type URLs to resume processing. If it is left empty all Msg processing for type URLs that the account is authorized to trip will resume."
        }
      ],
      "amino": "cosmos-sdk/MsgResetCircuitBreaker"
    },
    "cosmos.distribution.v1beta1.MsgFundCommunityPool": {
      "fields": [
        {
          "name": "amount",
          "kind": "message",
          "ref": "cosmos.base.v1beta1.Coin",
          "repeated": true
        },
        {
          "name": "depositor",
          "kind": "string"
        }
      ],
      "amino": "cosmos-sdk/MsgFundCommunityPool"
    },
    "cosmos.distribution.v1beta1.MsgSetWithdrawAddress": {
      "fields": [
        {
          "name": "delegator_address",
          "kind": "string"
        },
        {
          "name": "withdraw_address",
          "kind": "string"
        }
      ],
      "amino": "cosmos-sdk/MsgModifyWithdrawAddress"
    },
    "cosmos.distribution.v1beta1.MsgWithdrawDelegatorReward": {
      "fields": [
        {
          "name": "delegator_address",
          "kind": "string"
        },
        {
          "name": "validator_address",
          "kind": "string"
        }
      ],
      "amino": "cosmos-sdk/MsgWithdrawDelegationReward"
    },
    "cosmos.distribution.v1beta1.MsgWithdrawValidatorCommission": {
      "fields": [
        {
          "name": "validator_address",
          "kind": "string"
        }
      ],
      "amino": "cosmos-sdk/MsgWithdrawValidatorCommission"
    },
    "cosmos.feegrant.v1beta1.MsgGrantAllowance": {
      "fields": [
        {
          "name": "granter",
          "kind": "string",
          "doc": "granter is the address of the user granting an allowance of their funds."
        },
        {
          "name": "grantee",
          "kind": "string",
          "doc": "grantee is the address of the user being granted an allowance of another user's funds."
        },
        {
          "name": "allowance",
          "kind": "unsupported",
          "note": "a value of one of several types (Any)",
          "doc": "allowance can be any of basic, periodic, allowed fee allowance."
        }
      ],
      "amino": "cosmos-sdk/MsgGrantAllowance"
    },
    "cosmos.feegrant.v1beta1.MsgRevokeAllowance": {
      "fields": [
        {
          "name": "granter",
          "kind": "string",
          "doc": "granter is the address of the user granting an allowance of their funds."
        },
        {
          "name": "grantee",
          "kind": "string",
          "doc": "grantee is the address of the user being granted an allowance of another user's funds."
        }
      ],
      "amino": "cosmos-sdk/MsgRevokeAllowance"
    },
    "cosmos.gov.v1.MsgCancelProposal": {
      "fields": [
        {
          "name": "proposal_id",
          "kind": "uint64",
          "doc": "proposal_id defines the unique id of the proposal."
        },
        {
          "name": "proposer",
          "kind": "string",
          "doc": "proposer is the account address of the proposer."
        }
      ],
      "amino": "cosmos-sdk/v1/MsgCancelProposal"
    },
    "cosmos.gov.v1.MsgDeposit": {
      "fields": [
        {
          "name": "proposal_id",
          "kind": "uint64",
          "doc": "proposal_id defines the unique id of the proposal."
        },
        {
          "name": "depositor",
          "kind": "string",
          "doc": "depositor defines the deposit addresses from the proposals."
        },
        {
          "name": "amount",
          "kind": "message",
          "ref": "cosmos.base.v1beta1.Coin",
          "repeated": true,
          "doc": "amount to be deposited by depositor."
        }
      ],
      "amino": "cosmos-sdk/v1/MsgDeposit"
    },
    "cosmos.gov.v1.MsgSubmitProposal": {
      "fields": [
        {
          "name": "messages",
          "kind": "any",
          "repeated": true,
          "doc": "messages are the arbitrary messages to be executed if proposal passes."
        },
        {
          "name": "initial_deposit",
          "kind": "message",
          "ref": "cosmos.base.v1beta1.Coin",
          "repeated": true,
          "doc": "initial_deposit is the deposit value that must be paid at proposal submission."
        },
        {
          "name": "proposer",
          "kind": "string",
          "doc": "proposer is the account address of the proposer."
        },
        {
          "name": "metadata",
          "kind": "string",
          "doc": "metadata is any arbitrary metadata attached to the proposal."
        },
        {
          "name": "title",
          "kind": "string",
          "doc": "title is the title of the proposal."
        },
        {
          "name": "summary",
          "kind": "string",
          "doc": "summary is the summary of the proposal"
        },
        {
          "name": "expedited",
          "kind": "bool",
          "doc": "expedited defines if the proposal is expedited or not"
        }
      ],
      "amino": "cosmos-sdk/v1/MsgSubmitProposal"
    },
    "cosmos.gov.v1.MsgVote": {
      "fields": [
        {
          "name": "proposal_id",
          "kind": "uint64",
          "doc": "proposal_id defines the unique id of the proposal."
        },
        {
          "name": "voter",
          "kind": "string",
          "doc": "voter is the voter address for the proposal."
        },
        {
          "name": "option",
          "kind": "enum",
          "ref": "cosmos.gov.v1.VoteOption",
          "doc": "option defines the vote option."
        },
        {
          "name": "metadata",
          "kind": "string",
          "doc": "metadata is any arbitrary metadata attached to the Vote."
        }
      ],
      "amino": "cosmos-sdk/v1/MsgVote"
    },
    "cosmos.gov.v1.MsgVoteWeighted": {
      "fields": [
        {
          "name": "proposal_id",
          "kind": "uint64",
          "doc": "proposal_id defines the unique id of the proposal."
        },
        {
          "name": "voter",
          "kind": "string",
          "doc": "voter is the voter address for the proposal."
        },
        {
          "name": "options",
          "kind": "message",
          "ref": "cosmos.gov.v1.WeightedVoteOption",
          "repeated": true,
          "doc": "options defines the weighted vote options."
        },
        {
          "name": "metadata",
          "kind": "string",
          "doc": "metadata is any arbitrary metadata attached to the VoteWeighted."
        }
      ],
      "amino": "cosmos-sdk/v1/MsgVoteWeighted"
    },
    "cosmos.gov.v1.WeightedVoteOption": {
      "fields": [
        {
          "name": "option",
          "kind": "enum",
          "ref": "cosmos.gov.v1.VoteOption",
          "doc": "option defines the valid vote options, it must not contain duplicate vote options."
        },
        {
          "name": "weight",
          "kind": "string",
          "doc": "weight is the vote weight associated with the vote option."
        }
      ],
      "amino": "cosmos-sdk/v1/WeightedVoteOption"
    },
    "cosmos.staking.v1beta1.MsgBeginRedelegate": {
      "fields": [
        {
          "name": "delegator_address",
          "kind": "string"
        },
        {
          "name": "validator_src_address",
          "kind": "string"
        },
        {
          "name": "validator_dst_address",
          "kind": "string"
        },
        {
          "name": "amount",
          "kind": "message",
          "ref": "cosmos.base.v1beta1.Coin",
          "required": true
        }
      ],
      "amino": "cosmos-sdk/MsgBeginRedelegate"
    },
    "cosmos.staking.v1beta1.MsgCancelUnbondingDelegation": {
      "fields": [
        {
          "name": "delegator_address",
          "kind": "string"
        },
        {
          "name": "validator_address",
          "kind": "string"
        },
        {
          "name": "amount",
          "kind": "message",
          "ref": "cosmos.base.v1beta1.Coin",
          "required": true,
          "doc": "amount is always less than or equal to unbonding delegation entry balance"
        },
        {
          "name": "creation_height",
          "kind": "int64",
          "doc": "creation_height is the height which the unbonding took place."
        }
      ],
      "amino": "cosmos-sdk/MsgCancelUnbondingDelegation"
    },
    "cosmos.staking.v1beta1.MsgDelegate": {
      "fields": [
        {
          "name": "delegator_address",
          "kind": "string"
        },
        {
          "name": "validator_address",
          "kind": "string"
        },
        {
          "name": "amount",
          "kind": "message",
          "ref": "cosmos.base.v1beta1.Coin",
          "required": true
        }
      ],
      "amino": "cosmos-sdk/MsgDelegate"
    },
    "cosmos.staking.v1beta1.MsgUndelegate": {
      "fields": [
        {
          "name": "delegator_address",
          "kind": "string"
        },
        {
          "name": "validator_address",
          "kind": "string"
        },
        {
          "name": "amount",
          "kind": "message",
          "ref": "cosmos.base.v1beta1.Coin",
          "required": true
        }
      ],
      "amino": "cosmos-sdk/MsgUndelegate"
    },
    "ibc.applications.transfer.v1.MsgTransfer": {
      "fields": [
        {
          "name": "source_port",
          "kind": "string",
          "doc": "the port on which the packet will be sent"
        },
        {
          "name": "source_channel",
          "kind": "string",
          "doc": "the channel by which the packet will be sent"
        },
        {
          "name": "token",
          "kind": "message",
          "ref": "cosmos.base.v1beta1.Coin",
          "required": true,
          "doc": "token to be transferred"
        },
        {
          "name": "sender",
          "kind": "string",
          "doc": "the sender address"
        },
        {
          "name": "receiver",
          "kind": "string",
          "doc": "the recipient address on the destination chain"
        },
        {
          "name": "timeout_height",
          "kind": "message",
          "ref": "ibc.core.client.v1.Height",
          "required": true,
          "doc": "Timeout height relative to the current block height. If you are sending with IBC v1 protocol, either timeout_height or timeout_timestamp must be set. If you are sending with IBC v2 protocol, timeout_…"
        },
        {
          "name": "timeout_timestamp",
          "kind": "uint64",
          "doc": "Timeout timestamp in absolute nanoseconds since unix epoch. If you are sending with IBC v1 protocol, either timeout_height or timeout_timestamp must be set. If you are sending with IBC v2 protocol, t…"
        },
        {
          "name": "memo",
          "kind": "string",
          "doc": "optional memo"
        },
        {
          "name": "encoding",
          "kind": "string",
          "doc": "optional encoding"
        }
      ],
      "amino": "cosmos-sdk/MsgTransfer"
    },
    "ibc.core.client.v1.Height": {
      "fields": [
        {
          "name": "revision_number",
          "kind": "uint64",
          "doc": "the revision that the client is currently on"
        },
        {
          "name": "revision_height",
          "kind": "uint64",
          "doc": "the height within the given revision"
        }
      ],
      "amino": "cosmos-sdk/Height"
    },
    "ratelimit.v1.MsgUpdateRateLimit": {
      "fields": [
        {
          "name": "authority",
          "kind": "string",
          "doc": "Authority defines the x/gov module account"
        },
        {
          "name": "denom",
          "kind": "string",
          "doc": "Denom for the rate limit, as it appears on the rate limited chain When rate limiting a non-native token, this will be an ibc denom"
        },
        {
          "name": "channel_or_client_id",
          "kind": "string",
          "doc": "ChannelId for the rate limit, on the side of the rate limited chain"
        },
        {
          "name": "max_percent_send",
          "kind": "string",
          "doc": "MaxPercentSend defines the threshold for outflows The threshold is defined as a percentage (e.g. 10 indicates 10%)"
        },
        {
          "name": "max_percent_recv",
          "kind": "string",
          "doc": "MaxPercentSend defines the threshold for inflows The threshold is defined as a percentage (e.g. 10 indicates 10%)"
        },
        {
          "name": "duration_hours",
          "kind": "uint64",
          "doc": "DurationHours specifies the number of hours before the rate limit is reset (e.g. 24 indicates that the rate limit is reset each day)"
        }
      ],
      "amino": "ratelimit/MsgUpdateRateLimit"
    }
  },
  "enums": {
    "bze.dao.DaoType": [
      [
        "DAO_TYPE_STATIC_LIST",
        0
      ],
      [
        "DAO_TYPE_STAKE",
        1
      ]
    ],
    "bze.dao.DepositRefundPolicy": [
      [
        "ALWAYS",
        0
      ],
      [
        "ONLY_PASSED",
        1
      ],
      [
        "NEVER",
        2
      ]
    ],
    "bze.dao.FundsDestination": [
      [
        "BURN",
        0
      ],
      [
        "TREASURY",
        1
      ]
    ],
    "bze.dao.VoteOption": [
      [
        "VOTE_OPTION_UNSPECIFIED",
        0
      ],
      [
        "YES",
        1
      ],
      [
        "NO",
        2
      ],
      [
        "ABSTAIN",
        3
      ]
    ],
    "cosmos.gov.v1.VoteOption": [
      [
        "VOTE_OPTION_UNSPECIFIED",
        0
      ],
      [
        "VOTE_OPTION_YES",
        1
      ],
      [
        "VOTE_OPTION_ABSTAIN",
        2
      ],
      [
        "VOTE_OPTION_NO",
        3
      ],
      [
        "VOTE_OPTION_NO_WITH_VETO",
        4
      ]
    ]
  }
};
