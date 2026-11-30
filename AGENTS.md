# Product Finder development rules

Read `docs/DEVELOPMENT.md` and current Git status first. This repository contains
Product Finder, Image Studio and the BUYMA/KREAM Chrome extension.

- Work within the requested scope. Preserve unrelated changes and user originals.
- Product, color and price-group identity must remain distinct.
- Photos/logos are browser-local IndexedDB; batch/workspace uses localStorage.
  A clone or deployment does not restore these stores.
- Preserve original images, edited-image ancestry and previous-photo restoration.
- Never invent purchase prices, stock, materials or other unverified product facts.
- New paid services, credit purchases and automatic top-ups require approval.
- Never expose credentials in source, bundles, CSV, logs or documentation.
- Product description belongs in 商品コメント; fixed notes in 色サイズ補足.
- Purchase period90 days, quantity10. Available stock1, explicit purchase-bid stock0.
  Unavailable size rows are included. More than20 size rows blocks CSV.
- Common BUYMA base price plus size-name surcharges and exact shipping IDs.
  Preserve 1,000-yen automatic rounding, waivers/manual/inquiry/discount overrides.
- Show full estimated duty and consumption tax; pricing applies one third of the sum
  as an explicit business assumption, not legal relief.
- Keep unpriced queue stable after entering prices and preserve manual exclusions.
- Role references are in `.codex/agents/`; they do not run persistent agents.
  Avoid concurrent editing of shared entrypoints.
- Run relevant regression tests and TypeScript/build. Report only actual checks.
- Remove recorded temporary test artifacts; keep real listing files and originals.
- Preserve message origin/window/job checks, strict fetch allowlists and Google isolation.
- Publishing this repository does not authorize production deployment or billing changes.
- Report changes, validation and limitations in Korean.
