# Changelog

## [5.0.1](https://github.com/vincedelmas/MyLists/compare/v5.0.0...v5.0.1) (2026-12-31)


### Bug Fixes

* **client:** fix browser CSP error, subpage canonical links, llms.txt, and asset bundling ([b8eb5fc](https://github.com/vincedelmas/MyLists/commit/b8eb5fc8f215b35b5337fc1b12e537e51147d27a))
* **client:** show initial loading skeleton immediately on SPA boot ([f732ac4](https://github.com/vincedelmas/MyLists/commit/f732ac4109fb47967162615c7b2cec5d62415f29))

## [5.0.0](https://github.com/vincedelmas/MyLists/compare/v4.15.2...v5.0.0) (2026-12-30)


### ⚠ BREAKING CHANGES

* **server:** replaces TanStack Start server functions and SSR runtime with a native Bun HTTP server, oRPC v2 RPC API, and Vite SPA build.

### Bug Fixes

* **client:** preserve recap media order, root 404 boundaries, achievement toasts, auth transitions, and SPA meta tags ([64a7f42](https://github.com/vincedelmas/MyLists/commit/64a7f426649f3eb675f5253baa097e3cfba1d7e1))
* **security:** harden RPC CSRF/origin checks, session cookie forwarding, admin step-up binding, impersonation expiry, and privacy boundaries ([64a7f42](https://github.com/vincedelmas/MyLists/commit/64a7f426649f3eb675f5253baa097e3cfba1d7e1))


### Performance Improvements

* **build:** adopt Bun 1.5 AOT binary build, sync SQLite queries, and trimmed RPC payloads ([64a7f42](https://github.com/vincedelmas/MyLists/commit/64a7f426649f3eb675f5253baa097e3cfba1d7e1))


### Code Refactoring

* **client:** adopt @orpc/tanstack-query with meta-based invalidation and consolidated Zod schemas ([64a7f42](https://github.com/vincedelmas/MyLists/commit/64a7f426649f3eb675f5253baa097e3cfba1d7e1))
* **media:** unify media plugin architecture across shared definitions, server modules, client configs, and discriminated RPC outputs ([64a7f42](https://github.com/vincedelmas/MyLists/commit/64a7f426649f3eb675f5253baa097e3cfba1d7e1))
* **server:** migrate from TanStack Start to Bun HTTP server, oRPC v2, and Vite SPA ([64a7f42](https://github.com/vincedelmas/MyLists/commit/64a7f426649f3eb675f5253baa097e3cfba1d7e1))
* **server:** migrate server domains to reads/mutations modules, remove DI container, and upgrade MCP to v2 ([64a7f42](https://github.com/vincedelmas/MyLists/commit/64a7f426649f3eb675f5253baa097e3cfba1d7e1))

## [4.15.2](https://github.com/vincedelmas/MyLists/compare/v4.15.1...v4.15.2) (2026-12-25)


### Bug Fixes

* **details:** prevent duplicate sections when switching titles ([#116](https://github.com/vincedelmas/MyLists/issues/116)) ([bc6d2e7](https://github.com/vincedelmas/MyLists/commit/bc6d2e7f80af701d1db26474ce35c959512f5491))


### Code Refactoring

* **filters:** unify browse and dynamic list filters end-to-end with docked editor ([12d46f8](https://github.com/vincedelmas/MyLists/commit/12d46f8a031c65d1b0435c096d01a3b3847ab807))

## [4.15.1](https://github.com/vincedelmas/MyLists/compare/v4.15.0...v4.15.1) (2026-12-17)


### Bug Fixes

* **client:** resolve regressions from frontend cleanup refactors ([b85c093](https://github.com/vincedelmas/MyLists/commit/b85c0935403d56734cbf40556344e1bd4c3038d0))


### Code Refactoring

* **client:** adopt React 19 Activity, Context, and compiler memo ([9472c34](https://github.com/vincedelmas/MyLists/commit/9472c34a5b79ba52a9f43cc242c13a572852df70))
* **client:** adopt useEffectEvent to remove ref syncs and listener resubs ([da51e18](https://github.com/vincedelmas/MyLists/commit/da51e189c840c913a5aa7975b62c4b4f196879f0))
* **client:** clean up charts, leaderboards, collections, styles, and walkthrough bugs ([6af6c63](https://github.com/vincedelmas/MyLists/commit/6af6c6337c7337dc83ddcdde240fe8c87da138ea))
* **client:** consolidate coupled UI state into discriminated unions and single state objects ([63033b4](https://github.com/vincedelmas/MyLists/commit/63033b4a93e7925e29555128b9522e7bf7a03e82))
* **client:** derive pending and error state from mutations instead of useState ([f821710](https://github.com/vincedelmas/MyLists/commit/f8217102b40287fc9f5cbbc9ad5eae81ad78b2f3))
* **client:** remove unnecessary effects, fix stale state and timer bugs, and dedup media shelves ([08d216e](https://github.com/vincedelmas/MyLists/commit/08d216ecf42d6cd89cfa422ae84c89715ab1ce09))
* **client:** replace per-media card wrappers with media-config render hooks ([701ec8e](https://github.com/vincedelmas/MyLists/commit/701ec8e40d25fb6c7f8395b685662b5b69928ee5))
* **client:** simplify TablePagination and remove useTablePagination ([554d50f](https://github.com/vincedelmas/MyLists/commit/554d50fd1032a2f0efc55604cea6720d08541d0e))
* **client:** unify tracking and dynamic list results and remove per-media table cols ([3a2039d](https://github.com/vincedelmas/MyLists/commit/3a2039d7491906b0bba131b796cb714758af13e8))
* **filters:** remove dead metadata filter type and single-use filter wrappers ([ce8680e](https://github.com/vincedelmas/MyLists/commit/ce8680e05403422380b9009cece983927ff08abb))
* **media:** pass update mutation and backlogMode into media user details ([07b9f51](https://github.com/vincedelmas/MyLists/commit/07b9f51e8889b8a1841b6828a6a461e80be0bbf6))
* **search:** inline single-use navbar search helpers and show root filter errors ([0d04545](https://github.com/vincedelmas/MyLists/commit/0d04545d5b4648a4965265b22bea8f44261ce26f))

## [4.15.0](https://github.com/vincedelmas/MyLists/compare/v4.14.0...v4.15.0) (2026-12-15)


### Features

* **moty:** add news & features entry, dismissible unlock notice, stricter edit modal dismissal, and remove image blurb quote ([3143e4b](https://github.com/vincedelmas/MyLists/commit/3143e4be1ff3dc25a1cc9ea3e3c7305158f8c95d))

## [4.14.0](https://github.com/vincedelmas/MyLists/compare/v4.13.0...v4.14.0) (2026-12-15)


### Features

* **profile:** add media of the year (MOTY) showcase, archive, and shareable card ([e8c9df8](https://github.com/vincedelmas/MyLists/commit/e8c9df8abc9a5657c059e4901f4528fb4b841c72))


### Bug Fixes

* **filters:** scale up filter sheet, toolbar controls, and pills on mobile ([16977ff](https://github.com/vincedelmas/MyLists/commit/16977ffc9abfb3d7c489d728d02b6bdf5e7b8cea))
* **year-recap:** use backdrops for wide hero cards, scope share image per tab, and show overview title hours ([0f2cc06](https://github.com/vincedelmas/MyLists/commit/0f2cc0682a429be9caef3c63cef7cb2be038a918))


### Code Refactoring

* unify URL search params, display modes, and canonical sort keys ([f9ceade](https://github.com/vincedelmas/MyLists/commit/f9ceadee90e85e14c928aa3f52343ef5dd78dbe1))

## [4.13.0](https://github.com/vincedelmas/MyLists/compare/v4.12.0...v4.13.0) (2026-12-14)


### Features

* add secret share links for tracking lists, dynamic lists, and collections ([4459fd6](https://github.com/vincedelmas/MyLists/commit/4459fd63a031eabf2eedc4e05f07e12a3a70ee44))
* **admin:** add 12-month media activity trends and grouped lists media mix chart ([7eafeff](https://github.com/vincedelmas/MyLists/commit/7eafeff6192ae55ee07078aa0e838fc8ffd0b894))
* **admin:** default runtime log browser to errors and warnings ([f7abed5](https://github.com/vincedelmas/MyLists/commit/f7abed56dfed840c6480b655afc449bf011b91d3))
* **tasks:** auto-lock media returning 404 during bulk refresh ([94b9455](https://github.com/vincedelmas/MyLists/commit/94b94556402e6b83ba8036113a218b587b85a81c))


### Performance Improvements

* **tasks:** parallelize independent refresh providers and image cleanup ([a5aeab3](https://github.com/vincedelmas/MyLists/commit/a5aeab37851ad39d3cc899628ae8ed382a2ab08d))


### Code Refactoring

* **admin:** simplify task history table and archive trace UI ([6685ef0](https://github.com/vincedelmas/MyLists/commit/6685ef09d901f125f773f7d8de9bc0ccd7501b03))
* reduce codebase size across server domains, UI components, and deps ([9d523af](https://github.com/vincedelmas/MyLists/commit/9d523af9cbca9398aaae8f76b68e68f3bbe965b7))
* remove dead code, unused props, oversized payloads, and fix type bugs ([72e0214](https://github.com/vincedelmas/MyLists/commit/72e0214427bcc7213010e1ab63ce9d05c2b6a322))
* **tasks:** drive CLI from JSON Schema, simplify admin task form, and drop dead metadata ([b03df03](https://github.com/vincedelmas/MyLists/commit/b03df037f622a8d0b145cb7390b14c6315a4127f))
* **tasks:** flatten single-step tasks and rename flush-api-monitoring ([6198f66](https://github.com/vincedelmas/MyLists/commit/6198f66a1c9145b483feaefed62e1977b4b70643))
* **tasks:** polish trace alignment, skip books in bulk refresh, and parallelize IO tasks ([6b266fd](https://github.com/vincedelmas/MyLists/commit/6b266fd6ae0e79f1f3926c272f720cb10d8e53bc))

## [4.12.0](https://github.com/vincedelmas/MyLists/compare/v4.11.0...v4.12.0) (2026-12-09)


### Features

* **filters:** unify browse filtering with activity period, multi-value matching, and tag management ([4083a38](https://github.com/vincedelmas/MyLists/commit/4083a38a64c8ce1a009980090a7b0fe71b506765))
* **lists:** unify compact multi-type Media and All media badges across collections and dynamic lists ([4083a38](https://github.com/vincedelmas/MyLists/commit/4083a38a64c8ce1a009980090a7b0fe71b506765))


### Bug Fixes

* **ui:** remove default thick border from ProfileIcon and scope hero ring to ProfileHeader ([4083a38](https://github.com/vincedelmas/MyLists/commit/4083a38a64c8ce1a009980090a7b0fe71b506765))


### Performance Improvements

* **backend:** add covering indexes, optimize hot queries, and parallelize TMDB refresh ([f437034](https://github.com/vincedelmas/MyLists/commit/f43703411cc751046cb464861dcc1469801b7670))
* **client:** split achievement icons and fix Rolldown code splitting ([de17329](https://github.com/vincedelmas/MyLists/commit/de1732976b132009c332fc543ed8dea6371d8d50))

## [4.11.0](https://github.com/vincedelmas/MyLists/compare/v4.10.1...v4.11.0) (2026-12-04)


### Features

* **images:** save new images as webp and clarify export and mcp wording ([31c1d39](https://github.com/vincedelmas/MyLists/commit/31c1d394424d9b86a23f31035867e78e225a481b))


### Code Refactoring

* **cli:** run sqlite migrations via bundled cli and clean up obsolete scripts ([d1ed45c](https://github.com/vincedelmas/MyLists/commit/d1ed45c7c0e95a7e3d99f37b354138bc5803e626))

## [4.10.1](https://github.com/vincedelmas/MyLists/compare/v4.10.0...v4.10.1) (2026-12-03)


### Code Refactoring

* **admin:** remove AI book cover curation and review tracking ([cecfad9](https://github.com/vincedelmas/MyLists/commit/cecfad9ee8488321b520b3ba7ee64e8746cd1c32))

## [4.10.0](https://github.com/vincedelmas/MyLists/compare/v4.9.1...v4.10.0) (2026-12-03)


### Features

* **admin:** tighten book cover checks, upgrade cover previews, and log direct edits ([d42f67a](https://github.com/vincedelmas/MyLists/commit/d42f67a4b4a4153d33ba98bf9dd6163f47ad7dd1))

## [4.9.1](https://github.com/vincedelmas/MyLists/compare/v4.9.0...v4.9.1) (2026-12-02)


### Bug Fixes

* **imports:** default active TV imports to S01.E01 and clamp episode progress ([e6c41ad](https://github.com/vincedelmas/MyLists/commit/e6c41ad0908c377a9d67b4091683316a6c152fcf))

## [4.9.0](https://github.com/vincedelmas/MyLists/compare/v4.8.0...v4.9.0) (2026-12-02)


### Features

* **admin:** decouple admin from core app and create book curation system ([dbbf829](https://github.com/vincedelmas/MyLists/commit/dbbf8291ffb89ccae519a6e18c76564f4ba9a41c))
* **settings:** redesign settings layout ([c2ea0bc](https://github.com/vincedelmas/MyLists/commit/c2ea0bc898f0dc9eaa34365ef077001b173d0eea))


### Performance Improvements

* **db:** tune SQLite reads ([204f6b4](https://github.com/vincedelmas/MyLists/commit/204f6b4241ac8a683fa767b485739f3c419a9ea8))


### Code Refactoring

* **anime:** remove language and country filters and stats ([4bf27b6](https://github.com/vincedelmas/MyLists/commit/4bf27b6f7d81e1e3e2973e5fac96fcd4d12c5790))
* **imports:** remove legacy status mapping from v3 parser ([1cac222](https://github.com/vincedelmas/MyLists/commit/1cac2225b4774dd52c61ef9ca0e9a090df96c038))

## [4.8.0](https://github.com/vincedelmas/MyLists/compare/v4.7.0...v4.8.0) (2026-12-01)


### Features

* **imports:** unify all-in-one JSON v3 imports, converter handoff, and full import reports ([ce2056a](https://github.com/vincedelmas/MyLists/commit/ce2056ae37b88d36f7be047f4e86b5adbdb1b15f))

## [4.7.0](https://github.com/vincedelmas/MyLists/compare/v4.6.0...v4.7.0) (2026-11-29)


### Features

* **achievements:** revamp achievements system with flat catalog, SVG badges, live toasts, and trophy room UI ([438c826](https://github.com/vincedelmas/MyLists/commit/438c826487ad2c4800960bc8a7ac7e5b02c89ba8))


### Performance Improvements

* **types:** optimize TypeScript type inference and break circular imports ([dda72ab](https://github.com/vincedelmas/MyLists/commit/dda72abb9510c10960b82e3366017a8b06ddb6c9))


### Code Refactoring

* **query:** centralize mutation invalidation in MutationCache and raise default staleTime ([d530f38](https://github.com/vincedelmas/MyLists/commit/d530f3888d840305832760230921eb970e05548c))
* **router:** drop unused SPA prerender mode and add root shell skeleton ([e4f7655](https://github.com/vincedelmas/MyLists/commit/e4f76552078a1d1b051351d9e02a9c6edeccf00b))

## [4.6.0](https://github.com/vincedelmas/MyLists/compare/v4.5.0...v4.6.0) (2026-11-27)


### Features

* **games:** add generic game achievements tracking and sorting ([fd6ad9c](https://github.com/vincedelmas/MyLists/commit/fd6ad9c85d6a3157433c86d7f531494730001bf8))

## [4.5.0](https://github.com/vincedelmas/MyLists/compare/v4.4.0...v4.5.0) (2026-11-23)


### Features

* **admin:** add admin MCP book-grouping tools ([e6733c7](https://github.com/vincedelmas/MyLists/commit/e6733c7a9202deab3e8195f3c1fae6e968a8b333))


### Code Refactoring

* remove game collection backfill and extract command palette items ([c07a43b](https://github.com/vincedelmas/MyLists/commit/c07a43bfbe099703dd17212508f027c9cabf4dc1))

## [4.4.0](https://github.com/vincedelmas/MyLists/compare/v4.3.0...v4.4.0) (2026-11-23)


### Features

* **media:** improve similar media ranking in /details page ([10fac6c](https://github.com/vincedelmas/MyLists/commit/10fac6c9dc51e24c41e70a4ea67162db02a7b079))

## [4.3.0](https://github.com/vincedelmas/MyLists/compare/v4.2.1...v4.3.0) (2026-11-22)


### Features

* **navbar:** add command palette analytics and news & features entry ([7a87fea](https://github.com/vincedelmas/MyLists/commit/7a87fea0485d1157e0b7831436206774960d5ec8))
* **navbar:** add local command palette shortcut (cmd+k) ([5404771](https://github.com/vincedelmas/MyLists/commit/54047718064d5e75f4d24ed796ebc92fd68b853b))
* **navbar:** add local command palette with double-shift and external search handoff ([f40616b](https://github.com/vincedelmas/MyLists/commit/f40616b7caf769357fe97d33887281296865c4de))
* **navbar:** add missing settings for command palette ([bda18c9](https://github.com/vincedelmas/MyLists/commit/bda18c9a8d31ead10cd8960d6aaacf6f5e59ce32))


### Bug Fixes

* **cache:** align serialization and use LRU memory eviction ([752170e](https://github.com/vincedelmas/MyLists/commit/752170e181943471bdc7a0920b3990aa658c249c))
* **container:** allow retry after init failure ([65e7a06](https://github.com/vincedelmas/MyLists/commit/65e7a0681d1ef0ebcdc819e720fa1df6f611bf86))
* disable session cookie cache and throttle view counts ([ca53abb](https://github.com/vincedelmas/MyLists/commit/ca53abbf544060e494cc4234f5ecf5c7b109f156))
* harden admin auth and bound memory cache ([8974a0e](https://github.com/vincedelmas/MyLists/commit/8974a0ee1480c5efe7bdb069684116f4f55f41b9))
* **server:** reject malformed paths and close resources on shutdown ([8f6669c](https://github.com/vincedelmas/MyLists/commit/8f6669c7cd32713f23fe1bfe3c2bd20e4f87f76a))


### Code Refactoring

* **tags:** link media tag assignments to user list entries ([ecfa712](https://github.com/vincedelmas/MyLists/commit/ecfa712ee3ab496a5d75423bd789c19c74b2d8af))

## [4.2.1](https://github.com/vincedelmas/MyLists/compare/v4.2.0...v4.2.1) (2026-11-21)


### Bug Fixes

* **books:** harden merge browsing and genre enrichment ([628ca00](https://github.com/vincedelmas/MyLists/commit/628ca0041dec1a50b769b930ad9b7155e2edc831))

## [4.2.0](https://github.com/vincedelmas/MyLists/compare/v4.1.1...v4.2.0) (2026-11-20)


### Features

* **books:** transition books to work-based model with edition snapshots and admin merge tool ([1f48808](https://github.com/vincedelmas/MyLists/commit/1f48808eb395c5a62ba5989e573c52b6f29dc8d0))
* redesign year recap share images ([7c880e3](https://github.com/vincedelmas/MyLists/commit/7c880e383d4be7ccb3c45c4c483b09d3a368d690))

## [4.1.1](https://github.com/vincedelmas/MyLists/compare/v4.1.0...v4.1.1) (2026-11-18)


### Bug Fixes

* **walkthrough:** prevent demo card requests ([0381ed9](https://github.com/vincedelmas/MyLists/commit/0381ed93b36e3e53276abf3282bbcfd4eb367836))

## [4.1.0](https://github.com/vincedelmas/MyLists/compare/v4.0.0...v4.1.0) (2026-11-18)


### Features

* **media:** add catalogue pages for media categories ([5818eb6](https://github.com/vincedelmas/MyLists/commit/5818eb646764e8d40bb4033bdcb63385b24f3f1b))


### Bug Fixes

* **stats:** link all ranked creators ([24804d4](https://github.com/vincedelmas/MyLists/commit/24804d4e25af459e532639dd5cfff652499fb7ed))

## [4.0.0](https://github.com/vincedelmas/MyLists/compare/v3.21.1...v4.0.0) (2026-11-18)


### ⚠ BREAKING CHANGES

* **db:** baseline Drizzle migrations at 0070

### Code Refactoring

* **db:** baseline Drizzle migrations at 0070 ([1fdd6d5](https://github.com/vincedelmas/MyLists/commit/1fdd6d53c51586445ac683357d6ca71b4fe22218))
* **db:** replace relational queries and remove unused relations ([0990edb](https://github.com/vincedelmas/MyLists/commit/0990edb63b25991e375b2460ef708268ae1be9cb))
* **db:** upgrade Drizzle to 1.0.0-rc.5 ([b853e24](https://github.com/vincedelmas/MyLists/commit/b853e24ffbbbe5449e59a2e86aaa665557ef4174))

## [3.21.1](https://github.com/vincedelmas/MyLists/compare/v3.21.0...v3.21.1) (2026-11-17)


### Code Refactoring

* **db:** delete title details automatically ([739c95d](https://github.com/vincedelmas/MyLists/commit/739c95deb57ae7343ce69fd67586c29008266d84))
* **db:** let tags exist without media assignments ([bd15a1b](https://github.com/vincedelmas/MyLists/commit/bd15a1b7100f95439272375494678b09d0e056e2))
* **db:** remove redundant achievement IDs ([01d1720](https://github.com/vincedelmas/MyLists/commit/01d1720b2fe4a53d9301432b430185d4a79ef6a6))
* **db:** simplify favorites and rating summaries ([9c2e80d](https://github.com/vincedelmas/MyLists/commit/9c2e80dc46111ebdafc7fb94632c1b3b333cc250))

## [3.21.0](https://github.com/vincedelmas/MyLists/compare/v3.20.1...v3.21.0) (2026-11-16)


### Features

* **continue:** add unified browsing controls and stable progress views ([f10c38a](https://github.com/vincedelmas/MyLists/commit/f10c38a43844dae31e729063e0b4329958be74ec))


### Bug Fixes

* **continue:** move pagination below results ([8859b19](https://github.com/vincedelmas/MyLists/commit/8859b19ec23238286295c3377780e517706061e8))
* stabilize media card badge positioning in Safari ([00accbe](https://github.com/vincedelmas/MyLists/commit/00accbeffbb169605cd4d18da3d27eefca5ddf13))


### Code Refactoring

* unify media card layout and responsive spacing ([f6f6e07](https://github.com/vincedelmas/MyLists/commit/f6f6e0742a1e7ab0e63c954337564f6ca1471228))

## [3.20.1](https://github.com/vincedelmas/MyLists/compare/v3.20.0...v3.20.1) (2026-11-13)


### Bug Fixes

* **collections:** show membership without tracking details ([fafd038](https://github.com/vincedelmas/MyLists/commit/fafd0387f6b3b43e3f82084df401be3add6c67f2))

## [3.20.0](https://github.com/vincedelmas/MyLists/compare/v3.19.1...v3.20.0) (2026-11-12)


### Features

* **media:** modernize poster cards across the app ([4083753](https://github.com/vincedelmas/MyLists/commit/40837530ee205dde22e26cfa31946027d9f72801))
* refresh user media activity panel and refine feed separators ([1c28f0c](https://github.com/vincedelmas/MyLists/commit/1c28f0c0ca424c9903d6d1a34bbd8a4c433eaa69))

## [3.19.1](https://github.com/vincedelmas/MyLists/compare/v3.19.0...v3.19.1) (2026-11-09)


### Bug Fixes

* **admin:** remove task history deletion confirmation ([923748f](https://github.com/vincedelmas/MyLists/commit/923748f146674df03e1247ee814d713221c8d9b6))
* **admin:** streamline log viewer controls and increase height ([1ce74b9](https://github.com/vincedelmas/MyLists/commit/1ce74b9eec1fb880827693b1d12b31985fbff474))
* **stats:** avoid division by zero for all-planned lists ([5eaf1d8](https://github.com/vincedelmas/MyLists/commit/5eaf1d8e1fbed2eb0fb072bd557f4aa6a450a97c))


### Performance Improvements

* reduce redundant queries and duplicate search work ([5db0b2b](https://github.com/vincedelmas/MyLists/commit/5db0b2b92033f2911396873dedf7d9e01b94f5f9))
* **stats:** reduce repeated scans and ranking work ([505d9ac](https://github.com/vincedelmas/MyLists/commit/505d9ac6198bd239d72ab76345caff1cfbd47070))
* streamline media queries and shared search logic ([260b2ae](https://github.com/vincedelmas/MyLists/commit/260b2ae251a6f636662cd18abbc98e8d30df0440))


### Code Refactoring

* clarify media ownership and consolidate shared workflows ([7134e5c](https://github.com/vincedelmas/MyLists/commit/7134e5c1cc12eac6170728dadde17a3caf755af0))
* colocate media val and consolidate app setup ([4475766](https://github.com/vincedelmas/MyLists/commit/4475766a12bd6f3e46388bf3938ce78393738406))
* consolidate import matching and remove redundant work ([b84db42](https://github.com/vincedelmas/MyLists/commit/b84db42be1e02767a57becf76c0d9fa1b93c2045))
* group media modules and consolidate stats flows ([a2975dd](https://github.com/vincedelmas/MyLists/commit/a2975ddb1103d8dd88c2eacd9bb417bc5707a247))
* **media:** colocate media contracts and presentation ([444d5f5](https://github.com/vincedelmas/MyLists/commit/444d5f531345f1358e92e0f9e05b86f825780768))
* **media:** consolidate import pipelines and activity adapters ([94ac36b](https://github.com/vincedelmas/MyLists/commit/94ac36b7d97da409770e1dd90236dbf78114b995))
* **media:** remove remaining status-handling redundancy ([5460c17](https://github.com/vincedelmas/MyLists/commit/5460c17a521273c0cdc8dbdf8a5d4337ee6407ed))
* **media:** unify statuses and simplify status handling ([acab6f9](https://github.com/vincedelmas/MyLists/commit/acab6f93ad84113c545cbe6ee729b2e1c0779076))

## [3.19.0](https://github.com/vincedelmas/MyLists/compare/v3.18.0...v3.19.0) (2026-11-05)


### Features

* **continue:** show remaining progress and time estimates ([14dffe3](https://github.com/vincedelmas/MyLists/commit/14dffe32320ae984e36cf7b63d63baf977bfb6e9))

## [3.18.0](https://github.com/vincedelmas/MyLists/compare/v3.17.0...v3.18.0) (2026-11-05)


### Features

* **logging:** persist rotating logs and unify auth logging ([c1e8aeb](https://github.com/vincedelmas/MyLists/commit/c1e8aeb6dd9e6bea8baed993c3e203e8ec4d5d46))


### Bug Fixes

* clarify Google Books server outage messages ([1a27305](https://github.com/vincedelmas/MyLists/commit/1a27305d658f366789a5c3c9c2b9c058be1bdfd2))


### Code Refactoring

* **mcp:** centralize strict schemas & simplify dynamic list instructions ([3716a93](https://github.com/vincedelmas/MyLists/commit/3716a936cd17a0b310efb582513d7eeae07a397c))
* **mcp:** consolidate live access checks into one query ([6f3e683](https://github.com/vincedelmas/MyLists/commit/6f3e68351915e0c3a0c11fe3e7faa75a72a9a6c2))
* **mcp:** extract query limits into shared module ([12d8c18](https://github.com/vincedelmas/MyLists/commit/12d8c187289b89a122881d074bf212c74863f318))
* **mcp:** refactor folders ([2334c0f](https://github.com/vincedelmas/MyLists/commit/2334c0f76eea93fe41bd2e508efb962194ce1415))

## [3.17.0](https://github.com/vincedelmas/MyLists/compare/v3.16.1...v3.17.0) (2026-10-31)


### Features

* **ui:** add consistent action loading and autosave feedback ([8b22d4b](https://github.com/vincedelmas/MyLists/commit/8b22d4bf130fb6339b356b16c5367a121e82d1a6))


### Bug Fixes

* exclude login-required searches from failure ([6e4ab3b](https://github.com/vincedelmas/MyLists/commit/6e4ab3b451cafdb2cee6d02c3acf411b1a4415cf))

## [3.16.1](https://github.com/vincedelmas/MyLists/compare/v3.16.0...v3.16.1) (2026-10-29)


### Bug Fixes

* toggle hidden ratings on tap and widen hit areas ([a7105e0](https://github.com/vincedelmas/MyLists/commit/a7105e04cd1228284c890acd128dacd7aa3344d5))

## [3.16.0](https://github.com/vincedelmas/MyLists/compare/v3.15.1...v3.16.0) (2026-10-29)


### Features

* add optional hiding of aggregate ratings and vote counts ([621ddda](https://github.com/vincedelmas/MyLists/commit/621ddda8baabdaa224d782b4406667b4c03d7317))

## [3.15.1](https://github.com/vincedelmas/MyLists/compare/v3.15.0...v3.15.1) (2026-10-28)


### Performance Improvements

* **analytics:** re-used posthog-lite ([6ccb3a1](https://github.com/vincedelmas/MyLists/commit/6ccb3a11086718eb16bfaa68f247c85b4ac206b5))


### Code Refactoring

* **media:** centralize identity-based cache synchronization ([6ccb3a1](https://github.com/vincedelmas/MyLists/commit/6ccb3a11086718eb16bfaa68f247c85b4ac206b5))

## [3.15.0](https://github.com/vincedelmas/MyLists/compare/v3.14.0...v3.15.0) (2026-10-27)


### Features

* refine mobile shortcuts and add dedicated mobile search ([45d913a](https://github.com/vincedelmas/MyLists/commit/45d913ab683df6973adbb05da39a78a7af518b2c))


### Bug Fixes

* **ui:** prevent calendar remounts and list view refetches ([645f401](https://github.com/vincedelmas/MyLists/commit/645f401df2ecc9fc483e96df0e8ed339134ab0c2))


### Performance Improvements

* apply saved media immediately and paginate social and continue lists ([a9c10c5](https://github.com/vincedelmas/MyLists/commit/a9c10c5574c098e1f1de2188e7787f72c874d353))
* defer analytics loading until after rendering ([5635c59](https://github.com/vincedelmas/MyLists/commit/5635c59c24852252bc5876d09e9ebb5b9c0d2bdf))
* fetch tracking header and list in parallel ([177f6ab](https://github.com/vincedelmas/MyLists/commit/177f6abf3e534d908486ecdd9a7039524cd2d409))
* keep media UI out of global search controls ([a430d15](https://github.com/vincedelmas/MyLists/commit/a430d15a7354d1d1288f0798feae5a329b2dc158))
* limit filtered dynamic-list covers to visible page ([bcaf360](https://github.com/vincedelmas/MyLists/commit/bcaf3609012d966ec41176844fa142977bc3776e))

## [3.14.0](https://github.com/vincedelmas/MyLists/compare/v3.13.1...v3.14.0) (2026-10-24)


### Features

* **admin:** list users with MCP connections ([8f1d654](https://github.com/vincedelmas/MyLists/commit/8f1d654b9a1959f0b819a666222c645ecae4b5ad))
* **feature-votes:** display tab counts as badges ([45a66a6](https://github.com/vincedelmas/MyLists/commit/45a66a66448b22172a6d9ff90785609997ee01b3))


### Bug Fixes

* **auth:** disable automatic JWT session header ([2d51535](https://github.com/vincedelmas/MyLists/commit/2d51535d953ecd8f29d6e43721992511e75ccbfe))
* **mcp:** enforce SQLite query memory limits with system library ([2d51535](https://github.com/vincedelmas/MyLists/commit/2d51535d953ecd8f29d6e43721992511e75ccbfe))
* **onboarding:** use self-contained SVG preview covers ([a7dd2e7](https://github.com/vincedelmas/MyLists/commit/a7dd2e7c3e02834463697528a9013ba001dcd0a4))


### Performance Improvements

* **docker:** remove unused musl binaries ([3bcccf8](https://github.com/vincedelmas/MyLists/commit/3bcccf8789d8cb02a2140e11ad74d81fcb1d0fe1))


### Code Refactoring

* **search:** simplify search navigation API ([3b13b97](https://github.com/vincedelmas/MyLists/commit/3b13b97873bef779a8638af292b3402ef20d3193))

## [3.13.1](https://github.com/vincedelmas/MyLists/compare/v3.13.0...v3.13.1) (2026-10-24)


### Bug Fixes

* include frontend config in Docker builds ([f17ff51](https://github.com/vincedelmas/MyLists/commit/f17ff517a9258784eddc18e46e1671c1ffc0ed1e))

## [3.13.0](https://github.com/vincedelmas/MyLists/compare/v3.12.0...v3.13.0) (2026-10-24)


### Features

* containerize MyLists server ([a3564d2](https://github.com/vincedelmas/MyLists/commit/a3564d24e1d563423bb6b1116b00d29d36709525))

## [3.12.0](https://github.com/vincedelmas/MyLists/compare/v3.11.0...v3.12.0) (2026-10-22)


### Features

* add per-type and per-media release notification preferences ([9d3e1b9](https://github.com/vincedelmas/MyLists/commit/9d3e1b92e34cb215596a1958d4cac678d5a65f40))
* add user search to community activity ([0767b9d](https://github.com/vincedelmas/MyLists/commit/0767b9d7a89241ede060546aabe31bde76164a4f))
* **media:** add TMDB & IGDB backdrops using provider data ([f08eef9](https://github.com/vincedelmas/MyLists/commit/f08eef9124138f6231c3fd13d55c55aae8c0f3ba))
* **media:** google cover search across forms ([1bf8957](https://github.com/vincedelmas/MyLists/commit/1bf8957ce4220020d570a5672450af55fb8c8e63))


### Bug Fixes

* **analytics:** temporarily use full PostHog SDK for surveys ([153548e](https://github.com/vincedelmas/MyLists/commit/153548ed0841d6e4423816118276fe99b458f51d))
* **imports:** prioritize IMDb IDs over title matching ([dbb2cd0](https://github.com/vincedelmas/MyLists/commit/dbb2cd0e167f61a5f07f970a12d7c29bb63576d3))

## [3.11.0](https://github.com/vincedelmas/MyLists/compare/v3.10.0...v3.11.0) (2026-10-19)


### Features

* **admin:** show MCP connected user count ([ac7f87a](https://github.com/vincedelmas/MyLists/commit/ac7f87a5c3275a8c1ca6154a6c617eafd2db4e86))
* **books:** Add manual books if missing from API ([91beeef](https://github.com/vincedelmas/MyLists/commit/91beeef7c7865c53615e3a9437336c2aa3b5f407))


### Code Refactoring

* **admin:** redesign and shared components ([b7efeb8](https://github.com/vincedelmas/MyLists/commit/b7efeb8fed0cae7aaf515d4cea5ce6bf0652972f))

## [3.10.0](https://github.com/vincedelmas/MyLists/compare/v3.9.0...v3.10.0) (2026-10-16)


### Features

* **collections:** keep editor actions visible while scrolling ([602045e](https://github.com/vincedelmas/MyLists/commit/602045e0d2b1ef8ccfc08911e36164d02699517c))
* **collections:** support multiple media types in a single collection ([602045e](https://github.com/vincedelmas/MyLists/commit/602045e0d2b1ef8ccfc08911e36164d02699517c))
* **filters:** browse tags without searching and share filtering controls across list views ([602045e](https://github.com/vincedelmas/MyLists/commit/602045e0d2b1ef8ccfc08911e36164d02699517c))
* **games:** load HLTB times asynchronously ([d020c7e](https://github.com/vincedelmas/MyLists/commit/d020c7e2428c7197331655cf1b587a2b02cc3f14))
* **lists:** add saved dynamic lists with live results, presets and per-media filtering ([602045e](https://github.com/vincedelmas/MyLists/commit/602045e0d2b1ef8ccfc08911e36164d02699517c))
* **lists:** introduce dynamic lists and unified media browsing ([602045e](https://github.com/vincedelmas/MyLists/commit/602045e0d2b1ef8ccfc08911e36164d02699517c))
* **lists:** unify browsing for tracking lists, dynamic lists, collections and continue lists ([602045e](https://github.com/vincedelmas/MyLists/commit/602045e0d2b1ef8ccfc08911e36164d02699517c))
* **mcp:** connect assistants through OAuth with read-only or write access and connection management ([602045e](https://github.com/vincedelmas/MyLists/commit/602045e0d2b1ef8ccfc08911e36164d02699517c))
* **mcp:** enable read-only SQL analysis of the connected user's media and activity ([602045e](https://github.com/vincedelmas/MyLists/commit/602045e0d2b1ef8ccfc08911e36164d02699517c))
* **mcp:** support catalog search, media tracking, tags and dynamic list creation ([602045e](https://github.com/vincedelmas/MyLists/commit/602045e0d2b1ef8ccfc08911e36164d02699517c))
* **profile:** pin collections and dynamic lists to profiles and filter browsing to pinned items ([602045e](https://github.com/vincedelmas/MyLists/commit/602045e0d2b1ef8ccfc08911e36164d02699517c))


### Bug Fixes

* **auth:** prevent logout redirect races on private pages ([bed90e7](https://github.com/vincedelmas/MyLists/commit/bed90e7636ed14b749b34b4e957cb1632e013dee))
* **charts:** update bar chart scale configuration and improve tooltip styling ([602045e](https://github.com/vincedelmas/MyLists/commit/602045e0d2b1ef8ccfc08911e36164d02699517c))
* **collections:** clear items when changing media type ([6de6201](https://github.com/vincedelmas/MyLists/commit/6de6201c75500338fefd18ac0085b02214bb42d5))
* **media:** synchronize numeric editors when incoming values change ([602045e](https://github.com/vincedelmas/MyLists/commit/602045e0d2b1ef8ccfc08911e36164d02699517c))
* preserve nav search query when changing provider ([0f58bad](https://github.com/vincedelmas/MyLists/commit/0f58bad6c89eb05143ab9d7790fa55b78d212adf))
* **search:** display game release years in navigation search results ([602045e](https://github.com/vincedelmas/MyLists/commit/602045e0d2b1ef8ccfc08911e36164d02699517c))
* **year-recap:** make recap copy more natural ([911d304](https://github.com/vincedelmas/MyLists/commit/911d304cace744a9e377ba21c5ae8b4d8e66307f))


### Performance Improvements

* **profile:** batch pinned dynamic list counts and skip unnecessary cover loading ([602045e](https://github.com/vincedelmas/MyLists/commit/602045e0d2b1ef8ccfc08911e36164d02699517c))


### Code Refactoring

* **tags:** normalize tag assignments and remove synchronization triggers ([602045e](https://github.com/vincedelmas/MyLists/commit/602045e0d2b1ef8ccfc08911e36164d02699517c))
* **ui:** consolidate accessible tabs, form fields, loading states, alerts and shared media controls ([602045e](https://github.com/vincedelmas/MyLists/commit/602045e0d2b1ef8ccfc08911e36164d02699517c))

## [3.9.0](https://github.com/vincedelmas/MyLists/compare/v3.8.0...v3.9.0) (2026-09-30)


### Features

* replace coming next with release calendar ([6b4fb2b](https://github.com/vincedelmas/MyLists/commit/6b4fb2ba006ac5bc53cf8490847f35a10d880915))
* **search:** add movie and TV 'advanced' search ([e119d87](https://github.com/vincedelmas/MyLists/commit/e119d87d4eed193348eb371b5d5a9742cd75ec34))


### Bug Fixes

* **auth:** OAuth account deletion ([4de4fbe](https://github.com/vincedelmas/MyLists/commit/4de4fbe7e9b0807abefb7523fc19164545d6e464))
* **calendar:** restore accessible labels for day buttons ([351e91c](https://github.com/vincedelmas/MyLists/commit/351e91ce98fb1c35cd2d580cd70c389e4bddde64))

## [3.8.0](https://github.com/vincedelmas/MyLists/compare/v3.7.0...v3.8.0) (2026-09-18)


### Features

* **activity:** show progress counts on activity cards ([835ff42](https://github.com/vincedelmas/MyLists/commit/835ff42a2093aebf45058fa831ed26c8ec6c6cad))
* add continue dashboard and profile preview ([8ba9c15](https://github.com/vincedelmas/MyLists/commit/8ba9c1553c20b3b1ba7ccebf061da0430fdbf0d8))
* **coming-next:** add release counts to tab headers ([7565a2c](https://github.com/vincedelmas/MyLists/commit/7565a2c83664def226144c11b4e8ebeb2e3f5505))


### Bug Fixes

* **activity:** reconcile progress corrections with monthly activity ([affdf3f](https://github.com/vincedelmas/MyLists/commit/affdf3f88fc0f860b82cbe95b2b998c1deb69df7))
* **imports:** resolve IMDb movies by ID ([e955576](https://github.com/vincedelmas/MyLists/commit/e955576446a0ba2fbbb17b2c4ddcb526b60fd637))
* **test:** reset all media between e2e tests ([767a16d](https://github.com/vincedelmas/MyLists/commit/767a16d2d0f2ff0107ae744cdd302350319755d1))


### Performance Improvements

* **stats:** scope post-import recomputation to affected users ([d5864bd](https://github.com/vincedelmas/MyLists/commit/d5864bd26e59f84830908a9695f9d9af6afb9119))


### Code Refactoring

* **imports:** infer contracts from factory return types ([afa67c8](https://github.com/vincedelmas/MyLists/commit/afa67c8e1fe1b3df77de056557f4ae8994e1f454))

## [3.7.0](https://github.com/vincedelmas/MyLists/compare/v3.6.0...v3.7.0) (2026-09-13)


### Features

* **account:** require password confirmation for account deletion ([ec9fe8c](https://github.com/vincedelmas/MyLists/commit/ec9fe8c0f05684cd652ca3b8fa93068c89a1bec1))
* **auth:** require current email approval before changing address ([c523410](https://github.com/vincedelmas/MyLists/commit/c52341079298d74937c3e003d47fb8e238bfcb9a))
* **imports:** new import system ! ([f7d1a02](https://github.com/vincedelmas/MyLists/commit/f7d1a02ad3e3d08bf7a1a8303395d2a121d67a2c))


### Bug Fixes

* **tv:** clear migrated ratings for unwatched seasons ([2aa7099](https://github.com/vincedelmas/MyLists/commit/2aa7099d0860489f1bb7b19d7afb5eb8ee4b5b43))
* **ui:** update input styles for consistency ([dd793bb](https://github.com/vincedelmas/MyLists/commit/dd793bbe6597845024d2acbb2c987d19f921fa73))

## [3.6.0](https://github.com/vincedelmas/MyLists/compare/v3.5.2...v3.6.0) (2026-09-11)


### Features

* **tv:** add season ratings and rewatches ([b0120d7](https://github.com/vincedelmas/MyLists/commit/b0120d77a0c18710daed74f87878b9ad3a96f01b))


### Bug Fixes

* **accounts:** renew deletion grace period after warning retries ([578f31f](https://github.com/vincedelmas/MyLists/commit/578f31fa3fafa6577fcbe8f7a7e2af72c64ebc94))
* **accounts:** update collection like counts when deleting users ([ea704a4](https://github.com/vincedelmas/MyLists/commit/ea704a496ad4b2fbd8c35210cf8bb4146320333c))
* **activity:** apply title search before pagination ([c1359af](https://github.com/vincedelmas/MyLists/commit/c1359af3d47502855b50dd7b9f1d6bbed69d3824))
* **activity:** refresh cached totals after adding media ([45fc1dd](https://github.com/vincedelmas/MyLists/commit/45fc1dd93391226a8e199a623dcf1159ce4a9617))
* **auth:** download OAuth avatars before storing them ([80350e8](https://github.com/vincedelmas/MyLists/commit/80350e8ab93d47b722188e0a23d5bd3af23228a1))
* **auth:** validate usernames on user updates ([f2a0fdd](https://github.com/vincedelmas/MyLists/commit/f2a0fddc1858e96477d2467fc251d7d0b52b4f36))
* **collections:** reject nonexistent media IDs ([57c2ecd](https://github.com/vincedelmas/MyLists/commit/57c2ecd28f60cc82b25cdd5aaba15dc6158a8ee7))
* **docker:** launch compiled server entry point ([9d73c6e](https://github.com/vincedelmas/MyLists/commit/9d73c6eacaf9c62c263f72ec11196ac321dd2b93))
* **feed:** update profile feed locally after deletion ([1cd219e](https://github.com/vincedelmas/MyLists/commit/1cd219e421864e81d632afc1b51a0335772a08d8))
* **games:** preserve completion times during bulk refresh ([752dfaf](https://github.com/vincedelmas/MyLists/commit/752dfaf11a8aa9a1855b60f1996c8c888f1069b9))
* **images:** preserve newly saved images during cleanup ([54dad61](https://github.com/vincedelmas/MyLists/commit/54dad61a50089932fde3f8a3bddee0063f6647e0))
* **imports:** prefer provider IDs when matching media ([87807a7](https://github.com/vincedelmas/MyLists/commit/87807a78138d133fb5911e249ce58ee25e67803f))
* **lists:** prevent duplicate view counts ([12ff004](https://github.com/vincedelmas/MyLists/commit/12ff00424c28fb42e56787496824da1f1566191a))
* **lists:** refresh filter options after adding or removing media ([8587117](https://github.com/vincedelmas/MyLists/commit/858711769aa736c5df510c8298e8524338349b1c))
* **maintenance:** preserve active Moviedle movies during cleanup ([5b6e10d](https://github.com/vincedelmas/MyLists/commit/5b6e10d6e7e68e4ae2407ca772daffed2d8f8047))
* **media:** enforce unlocked defaults for automatic refresh ([dfbbe74](https://github.com/vincedelmas/MyLists/commit/dfbbe749cf1f7ebc201c816d1e57a8b1b0bbe54c))
* **media:** preserve existing covers when downloads fail ([c3fd6ac](https://github.com/vincedelmas/MyLists/commit/c3fd6acd6f67ada468599b705388f1e3720fa377))
* **media:** preserve reread totals on completion ([20c0d26](https://github.com/vincedelmas/MyLists/commit/20c0d265704f1a1661eeea848d4cab0fd6b908f8))
* **moviedle:** exclude the 200 most recent films ([d631ba2](https://github.com/vincedelmas/MyLists/commit/d631ba28c019b1be923ff05d1720a84fbaddddfc))
* **movies:** use fallback duration for zero TMDB runtimes ([610e1f3](https://github.com/vincedelmas/MyLists/commit/610e1f393b6ff0ffe556cdad8ab9026cf6c73bce))
* **notifications:** detect finales using the airing season ([76e6b15](https://github.com/vincedelmas/MyLists/commit/76e6b1561c00e0262ea0244ed7271e1086c66c41))
* **notifications:** display all social notifications ([cdab840](https://github.com/vincedelmas/MyLists/commit/cdab84030891589d0f570fa1a6000da0b3b196dd))
* **notifications:** resolve follow requests when dismissed ([79aedfc](https://github.com/vincedelmas/MyLists/commit/79aedfc359ae607ed40e040c3aed12ffa7057e95))
* **reading:** preserve partial progress when editing rereads ([5d3837e](https://github.com/vincedelmas/MyLists/commit/5d3837ebda5ded459a2c5a2ce7b52f675a27bbb3))
* **server:** correct static caching and drain requests on shutdown ([37fc7b9](https://github.com/vincedelmas/MyLists/commit/37fc7b9a8248b97c32760234d66e71f65364d167))
* **stats:** repair movie time on underflow ([f0f8642](https://github.com/vincedelmas/MyLists/commit/f0f86429e88669347180a698563bcfbccee30af5))
* strip sensitive query params from API error logs ([651525f](https://github.com/vincedelmas/MyLists/commit/651525fa1cc3e94da276b0bde1abd4ff1643c0e4))
* **tags:** refresh list filters after tag changes ([6b062f8](https://github.com/vincedelmas/MyLists/commit/6b062f8aab461b8c1f1c29f828eff13e136144fa))
* **tasks:** propagate failures after saving task results ([fb5cd2e](https://github.com/vincedelmas/MyLists/commit/fb5cd2e2b9917a8690b4009f6ff06bdbf8e15dae))
* **tv:** count first episode when starting a planned show ([637f422](https://github.com/vincedelmas/MyLists/commit/637f4220edf75aa0044fe3e0511c2ed8b738e980))


### Code Refactoring

* **media:** extract media queries from base repository ([99906fa](https://github.com/vincedelmas/MyLists/commit/99906fa465b76aa81d99f79b38ab9f785f66c809))
* **media:** replace repository and service inheritance with composition ([24cf07f](https://github.com/vincedelmas/MyLists/commit/24cf07f334daf4ca1c97d4eb4b68daaf742601d4))

## [3.5.2](https://github.com/vincedelmas/MyLists/compare/v3.5.1...v3.5.2) (2026-09-07)


### Bug Fixes

* init admin rate limiter lazily to prevent build hangs ([bab6fcc](https://github.com/vincedelmas/MyLists/commit/bab6fccfec4ab76363809f93a4b4cf104ee18534))

## [3.5.1](https://github.com/vincedelmas/MyLists/compare/v3.5.0...v3.5.1) (2026-09-07)


### Bug Fixes

* **cache:** periodically remove expired in-memory entries ([20c5703](https://github.com/vincedelmas/MyLists/commit/20c57031987ee2924cce9eed8044208e1401ee3e))
* **database:** atomic transactions and better write contention ([b7aab5a](https://github.com/vincedelmas/MyLists/commit/b7aab5afd3367d43503fd7a9e1d0eeb4793b3c06))
* **docker:** align deployment config and doc ([3f88211](https://github.com/vincedelmas/MyLists/commit/3f88211f0eb7e2366c7c7e444e7be03834375fcd))
* refresh media lists after editing ends ([fe906fe](https://github.com/vincedelmas/MyLists/commit/fe906fe0ec36278cd24bdc49a12f4fefe7a34fdd))
* **security:** prevent SSRF in cover image downloads ([7f03866](https://github.com/vincedelmas/MyLists/commit/7f03866c2db40dc0428fc1714e14200c02d6380d))
* track Bun lockfile for reproducible deployments ([cbde185](https://github.com/vincedelmas/MyLists/commit/cbde185b767306daddb1b25008076976f3df373d))


### Code Refactoring

* **auth:** refactor auth flow ([ba1154a](https://github.com/vincedelmas/MyLists/commit/ba1154ab8cf4d23138cd62c077f0367bb1953975))
* **ui:** simplify statistics card labels ([59b06c9](https://github.com/vincedelmas/MyLists/commit/59b06c98dd35141b0604d929b35a9ad4b6ba26c8))
* **utils:** replace clsx and tailwind-merge with cn ([d72ad45](https://github.com/vincedelmas/MyLists/commit/d72ad451174ecb18b4f1792eea3e83f0dbfd729f))

## [3.5.0](https://github.com/vincedelmas/MyLists/compare/v3.4.0...v3.5.0) (2026-09-02)


### Features

* **navigation:** make primary tabs link-backed ([90ace54](https://github.com/vincedelmas/MyLists/commit/90ace54f669cf4041e0b5b0c8eeaa163b155a46f))
* **ui:** redesign headers and pages ([799f667](https://github.com/vincedelmas/MyLists/commit/799f6675a86aa0ef02a67a79fe6daa56a91fdcf0))


### Bug Fixes

* **activity:** hide media type labels in yearly view ([549eb41](https://github.com/vincedelmas/MyLists/commit/549eb412454dbfceaa49f29d6c6ea0e6f6e5b0c8))
* **mal:** handle &gt; 64 char anime genre searches ([9d4bc2e](https://github.com/vincedelmas/MyLists/commit/9d4bc2ece7a9d5902305da3d5996df4e2e48768d))
* **ui:** revamp 404 / Unexpected Error page to full-width ([7b766bb](https://github.com/vincedelmas/MyLists/commit/7b766bbe845c35a135626808727af937aa022fd3))


### Code Refactoring

* **theme:** consolidate color tokens and palettes ([9625bf2](https://github.com/vincedelmas/MyLists/commit/9625bf28e9ea57455cfcbf25691ffcc1c868d5d3))

## [3.4.0](https://github.com/vincedelmas/MyLists/compare/v3.3.1...v3.4.0) (2026-08-29)


### Features

* add Mediadle leaderboard and refresh game layout ([fcba4c8](https://github.com/vincedelmas/MyLists/commit/fcba4c8486f4a2a18edfcb8d63e66661b885af35))
* revamp Which Came First game ([3b9ace7](https://github.com/vincedelmas/MyLists/commit/3b9ace76ef02e103055184f615b01dadfcce4e2c))


### Bug Fixes

* **auth:** legacy password hashes blob -&gt; str ([0ada097](https://github.com/vincedelmas/MyLists/commit/0ada0973130f30b55e261582ed14e6975a743d1b))

## [3.3.1](https://github.com/vincedelmas/MyLists/compare/v3.3.0...v3.3.1) (2026-08-27)


### Bug Fixes

* **app:** prevent browser APIs during SPA shell rendering ([b5ef693](https://github.com/vincedelmas/MyLists/commit/b5ef6932478112f7aa00e19bfdf8de317ce0e663))

## [3.3.0](https://github.com/vincedelmas/MyLists/compare/v3.2.0...v3.3.0) (2026-08-27)


### Features

* **auth:** upgrade Better Auth to 1.7.2 ([2ff7b88](https://github.com/vincedelmas/MyLists/commit/2ff7b8827e531131eecffbd89b4ec83963bfe265))


### Bug Fixes

* **activity:** correct yearly activity tracking ([c047596](https://github.com/vincedelmas/MyLists/commit/c04759610cd58b07948b23cf29f8b777c25f6b78))
* **hltb:** discover dynamic search endpoint ([fa3d638](https://github.com/vincedelmas/MyLists/commit/fa3d638b3d9209cd0b7fa20a4ee1c09f46b790c3))
* **media:** set deleted comments to null ([40d4717](https://github.com/vincedelmas/MyLists/commit/40d4717f498a1697452669057e817a3aeb25ad0c))
* **search:** prevent invalid book filter requests ([dd0b66a](https://github.com/vincedelmas/MyLists/commit/dd0b66a01f0de8e9de5dacdebcbb0a8db2ce34b1))


### Code Refactoring

* better date formatting and add title to stats ([e7bdc47](https://github.com/vincedelmas/MyLists/commit/e7bdc47385e41dfb6b1d80afc1e45e7865cd45e8))
* centralize query options in route context ([0d523d1](https://github.com/vincedelmas/MyLists/commit/0d523d12957744af20d3af7cf9660e7b6e803dcb))
* **react:** remove compiler-redundant memo ([d7f83cd](https://github.com/vincedelmas/MyLists/commit/d7f83cdeef600b76d4ea067843aaa479eb45fbf0))
* **table:** migrate to TanStack Table v9 ([122b63b](https://github.com/vincedelmas/MyLists/commit/122b63b3c96fc68bf5a0777adb5a54629b0b0ecb))

## [3.2.0](https://github.com/vincedelmas/MyLists/compare/v3.1.0...v3.2.0) (2026-08-17)


### Features

* **activity:** add full-year activity browsing and editing ([561383a](https://github.com/vincedelmas/MyLists/commit/561383ae11bd4f017aa37495e48eb139bc23f89b))
* **recap:** add configurable yearly cross-media recaps ([ef70c6f](https://github.com/vincedelmas/MyLists/commit/ef70c6f1599f25b80702ee7f6c8e298d0ab7f126))
* **recap:** add shareable 4:5 social cards ([91d32f9](https://github.com/vincedelmas/MyLists/commit/91d32f954c5d09adfaa3b723e3b28a3fc88f7609))
* **search:** redesign results with social and list context ([ae6e9dd](https://github.com/vincedelmas/MyLists/commit/ae6e9dd1cded032272bdd7919ace6a8e76fb3ffc))
* **stats:** redesign user and platform statistics dashboards ([2eca5e5](https://github.com/vincedelmas/MyLists/commit/2eca5e57ce7c415fae769f1a997488b5ef0d8d4c))


### Code Refactoring

* **media:** centralize statistics metadata and theme colors ([2802a6b](https://github.com/vincedelmas/MyLists/commit/2802a6be3cf249f772ccbc509b1aeb26d10662ec))
* **server:** split user concerns into focused domains ([9003eca](https://github.com/vincedelmas/MyLists/commit/9003eca8e2a0d2ae93bb3e564796ccf3121c0ddb))
* **ui:** consolidate info popovers ([1fc0d9e](https://github.com/vincedelmas/MyLists/commit/1fc0d9e0ab2ee28265edb0a1f77467370530095d))

## [3.1.0](https://github.com/vincedelmas/MyLists/compare/v3.0.0...v3.1.0) (2026-08-14)


### Features

* auto update completed status to on hold for tv ([d0bc9d1](https://github.com/vincedelmas/MyLists/commit/d0bc9d1c9b0ca94ab5e0fd7045155b4522479556))
* source trending games from IGDB PopScore ([32c1c92](https://github.com/vincedelmas/MyLists/commit/32c1c92862b45c13871392db6eb23a0bc4815f45))


### Bug Fixes

* add max-height and vertical overflow for collection items ([75864f9](https://github.com/vincedelmas/MyLists/commit/75864f90dab9ff4d9d6924b9c9098712bd9167f5))
* quick add button shape ([34f2d38](https://github.com/vincedelmas/MyLists/commit/34f2d388e940168b785395ccbf971de1e2315aae))


### Performance Improvements

* migrate from Recharts to TanStack Charts ([94d409f](https://github.com/vincedelmas/MyLists/commit/94d409fcec3838c780bd72920681943b4278b83f))
* replace PostHog with lite SDK ([7755c9e](https://github.com/vincedelmas/MyLists/commit/7755c9ef16d6aac43e94142872b0a0db1deaefd0))

## 3.0.0

### A new TypeScript foundation

MyLists 3.0 marks a complete technical rebuild of the app.

- MyLists is now a unified, full-stack TypeScript app.
- The former Python backend (flask) and JavaScript frontend have been replaced by an end-to-end type-safe codebase.
- Types now flow across the whole stack from the backend to the frontend.
- The app now runs on a modern Bun, TanStack Start, React, and Drizzle foundation.

Rather than noting every change made since the old v2.3.0, this release creates a clean new baseline for MyLists. Future versions and release notes will be managed using Release
Please (https://github.com/googleapis/release-please).
