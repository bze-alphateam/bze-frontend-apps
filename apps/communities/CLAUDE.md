# BZE Communities (communities.getbze.com)

Next.js frontend giving every Token Factory token (`factory/` denoms) a dedicated page on the BeeZee blockchain. React 19, Chakra UI v3. Accent color: **green**.

> Commands, env vars, patches, deploy: the **repo root README.md** owns all of that. This file is architecture only.
> Product/business/technical docs: Confluence space `B` → "Communities dApp" page tree. Jira epic: BZE-55.

## Architecture

All shared code comes from `@bze/bze-ui-kit`; this app only contains communities-specific logic and UI. Same pattern as dex/burner/staking: an app-specific `AssetsProvider` extends the lib's base `AssetsContextType`. Storage key version: `'5'`.

### What's local (app-specific)

```
src/
  app/              # Next.js pages (token directory at /, token pages at /token?denom=…) + api/skip proxy
                    # token/og = the token's share card (og:image): route handler over lib/token-site/share-card.ts (bank metadata + kit from the node,
                    #   logo from BZE Scan's asset list: https only, no-store + an in-memory cache, PNG/JPEG capped in bytes and pixels, SVG only through lib/token-site/safe-svg.ts;
                    #   text limited to what next/og's bundled font draws, so it never fetches fonts/emoji; drawn in the kit's dark palette).
                    #   Drawn only at its own URL (tokenCardPath, `v` = hash of what it draws): other `v`/params redirect there, except after a failed lookup (drawn in place, short cache); long cache only
                    #   when every lookup answered; anything without a card redirects to SITE_OG_IMAGE; 404 on a hidden build.
                    #   e2e: token-share-card.spec.ts, server-side reads answered by e2e/support/server-fetch.mjs.
  components/
    directory/      # Token directory (home): search, filters, sort, pages, brand-coloured cards
    token-site/     # The token page as a standalone site; kit/ = communities-only design kit (--ts-* vars),
                    # wallet/ = the token's own wallet drawer (Get/Send/Burn tabs; Get is trade/'s SwapForm) and its settings view (state in hooks/token-site/useTokenWallet)
                    # trade/ = the Trade section: pool price chart (hooks/token-site/usePoolChart, aggregator candles) + Buy/Sell panel; SwapForm (swaps via hooks/token-site/useTokenSwap) is shared with the wallet's Get tab
                    #         + "Liquidity pools" (hooks/token-site/useTokenPools): table of T's pools, inline Add/Remove liquidity forms (math in lib/token-site/liquidity)
                    # stake/ = the Stake section: holders pool (hooks/token-site/useHoldersPool), fixed-term programs (hooks/token-site/useFixedTermPrograms) + the StakeDialog both share
                    # earn/ = "Ways to earn T": programs paying T + other tokens' pools paying T (hooks/token-site/useEarnOpportunities, read by token-site.tsx
                    #         so the header links it only when it renders) as a compact list (5 rows, then "Show all"); the viewer's stakes come first
                    #         (hooks/token-site/useEarnPositions: two address-wide reads + one claimable read per staked holders pool), each with what it lets them claim;
                    #         Stake / Manage (Stake, Claim — disabled with nothing to claim —, Unstake) open the StakeDialog on the *other* token
                    # burn/ = the Burn section (hooks/token-site/useTokenBurn) + BurnForm, shared by the Burn dialog and the wallet's Burn tab;
                    #         raffle.tsx = the burn raffle in its slot (hooks/token-site/useTokenRaffle: joins + per-ticket results, kept in localStorage per wallet+denom for 1h after the last draw, checked on each NewBlock of the shared chain feed with a timer fallback; the slot shows a per-block ticket strip, toasts once the dialog is closed)
                    # fee mode (R12/R13): hooks/token-site/useTokenFeeMode (TokenFeeModeProvider in token-site.tsx) pays fees in T when it's eligible unless opted out
                    #         (communities:feeOptOut:<denom>), applied as a page-only override (ui-kit usePageFeeDenom), never written to the saved setting, dropped on leaving; low-liquidity mode = wallet/bze-fee.tsx notices + wallet/get-bze-panel.tsx (ui-kit useBuyBze)
                    # dao/ = the token's DAO: DaoSection under Stake (summary) and DaoPage (`/token/dao?denom=&dao=&tab=`: Overview, Proposals (`&status=&page=`), Treasury, SubDAOs; a SubDAO is the same page with its id; `&proposal=` = proposal/ProposalView of that DAO: what it does, tally, votes, vote / settle / cancel / clean up through `useProposalActions` and ui-kit's `useProposalActionFlow`; words in lib/token-site/dao-proposal.ts; once a proposal that changes this token is seen to run, by any read on its page, the token itself is read again, `useReloadTokenOnExecution`; `&propose=` = composer/NewProposal: a new proposal of that DAO over ui-kit's `useProposalComposer` / `useStagedActions` / `useActionEditor`, drawn in the site's style; the value names the form it opens with (lib/token-site/propose-start.ts), used once, then the address says `propose=new`; `&create=new` = create/CreateDao: T's admin, and nobody else, gives T a DAO: create a self-owned stake DAO, then MsgChangeAdmin to it (ui-kit's `useTokenHandOver`). Until the second transaction the DAO is found again by the create transaction kept in this browser, else by BZE Scan's creator, both checked on chain (ui-kit's `loadTokenDaoSetup`); a failed look-up never offers a second DAO. create/AdminOffer is the way there on the token page).
                    #         Which DAO: hooks/token-site/useTokenDao (the DAO that is T's admin and whose every voter source stakes T; ui-kit resolveTokenDao, `unknown` on a failed read)
                    #         + hooks/token-site/useSubDaos (the DAOs it created or accepted, one level per call, any voters; a DAO that only names it as its admin is never listed, counted, opened or offered in the composer: ui-kit `createSubDaoConsent`, and `useLineageConsent` for `&dao=`). Everything else is read through hooks/token-site/useDaoReads
                    #         (`DaoReadsProvider` swaps the reads in tests) over ui-kit's shared `dao/` logic; words in lib/token-site/dao.ts. A failed read is never shown as empty, zero or "no DAO"
    ui/             # BeeZee navbar (directory only), color mode, Chakra provider
  contexts/
    assets_context.tsx  # Communities AssetsProvider — extends lib's base AssetsContextType
  hooks/
    useCommunitiesContext.tsx  # Typed wrapper over useAssetsContext() (like staking's useStakingContext)
    useNavigation.tsx          # Route helpers
    useBlockchainListener.tsx  # WebSocket event subscriptions
```

## Release gate

`NEXT_PUBLIC_COMMUNITIES_ENABLED` (`src/lib/app-gate.ts`, hidden by default — only the literal `true` enables the app). `src/app/layout.tsx` swaps the whole app — providers included — for `src/components/under-construction/` when it is off, and the Skip proxy route returns 404. Mainnet (`.env.mainnet.dist`) ships with `false` until the public launch; testnet and local dev leave it on. Baked in at build time.

## Domain rules (short version — Confluence is the authority)

- Only `factory/` denoms get pages; the token page URL carries the denom URL-encoded in the `?denom=` query param (never in the path).
- The token page is a standalone site in the token's on-chain brand kit (`DEFAULT_DENOM_BRANDING` without one): no BeeZee navbar, logo or app links. Its visuals are communities-only components in `components/token-site/` — never restyle ui-kit visual components for it. The directory keeps the shared BeeZee top bar.
- Fee-eligibility (ui-kit `useFeeTokens().isValidFeeDenom`): an AMM pool paired with BZE whose BZE reserve exceeds tradebin `min_native_liquidity_for_module_swap`, and the token not halted. Eligible tokens pay network fees in themselves on their page (switch in the settings panel); the others show the BZE notices, the wallet's BZE row, "Runs on BeeZee" and Get BZE (Skip only).
