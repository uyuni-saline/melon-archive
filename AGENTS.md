# AGENTS.md

## Project scope

Melon Archive is a dependency-free userscript for Melonbooks product detail pages. It extracts product metadata, builds a normalized archive title, manages private doujin purchase records, and archives product images in browser storage or an authorized local directory.

Keep `README.md` user-facing. Installation, usage, permissions, privacy, troubleshooting, and support information belong there. Development notes, architecture, tests, release work, and implementation history belong in this file or the pull request description.

## Repository layout

- `melon-archive.user.js`: directly installable userscript and the complete runtime implementation.
- `test/core.test.cjs`: Node built-in tests for pure title, filename, URL, and extension logic.
- `package.json`: dependency-free syntax-check and test commands.
- `README.md`: end-user documentation only.

Do not introduce a build step unless the project grows enough to justify one. The file linked by `@downloadURL` must remain directly installable from the repository.

## Runtime architecture

The userscript is organized in the following order:

1. metadata block and constants
2. Melonbooks site definition
3. settings defaults, validation, and persistent storage helpers
4. pure normalization and title-building helpers
5. site and DOM extraction helpers
6. product archive extraction and IndexedDB helpers
7. cover discovery, image hashing, thumbnail, and directory helpers
8. page UI, purchase dialog, full-screen archive browser, and Shadow DOM settings dialog
9. startup and CommonJS test exports

Melonbooks selectors and visual colors belong in `SITE_DEFINITION`. Keep title formatting and filename handling independent of the DOM so they can be tested in Node.

## Preserved behavior

- Keep the local cart in per-product userscript keys, separate from settings and purchases. Confirm clearing and retain a recoverable snapshot. Only send explicitly selected items after confirmation through the normal product form, never one-click checkout. Stop on uncertainty without automatic retries.

- Left-aligned circle badges show event and/or 発行日 and use the title spacer without replacing promotions. Respect the persistent switch, visible doujin cards only, local purchase data before event cache, and at most two staggered same-origin requests. Never store failed responses as missing events or add purchases during lookup.

- On circle and search result pages, apply ebook, まとめ買い and optional sold-out filters before folding recognized print editions by circle, category and base title. Count each active filter independently and only collapsed variants. Check all four toggles, expansion beside the primary card, and original order on disabling folding. Preserve placeholders and individual product IDs.

- Default output format: `(イベント) [サークル (作家)] タイトル (ジャンル)`.
- The settings dialog may omit event, circle, author, or genre from the composed title, but must always retain the product title.
- If a circle exists without an author, preserve the empty `()` author placeholder.
- Include the genre by default when the page provides one, including `オリジナル`.
- Completed buttons remain clickable; only an active download temporarily disables its button.
- Keep the primary copy and download buttons content-sized so their widths adapt to the displayed text.
- Do not inject the action container more than once.
- Use the cover's detected image type for its filename extension.
- Replace the storefront's main heading text with the effective full archive title while preserving the heading element and its original styling.
- Include full-width `【...】` segments in the product title by default; allow the persistent setting to change the checkbox's initial state and the page checkbox to change the current state.
- Keep the replaced heading, copied title, and downloaded filename synchronized with that option.
- Show fixed-size field buttons for event, circle, author, title, and genre on the right side of the main product metadata when the corresponding setting is enabled.
- When a normalized field is empty, show `无{字段}信息`, apply the unavailable appearance, and disable its copy action.
- Display each field button as `label：value`; visually truncate overflow without changing the copied value.
- Each field-copy button copies only its normalized value without the full-title punctuation wrappers.
- Show the bracket option only when the original product title contains a paired full-width `【...】` segment, and place it after the two primary buttons in the same row.
- Label the bracket option `表示【】内容`.
- When enabled, normalize the detail table's `発行日` to `YYYY年MM月DD日` and display it directly above the storefront's existing `発売日` line.
- When enabled, make only the main product price clickable and keyboard-accessible; copy its current value as digits only without changing the displayed price text.
- When enabled, move the original favorite-circle and wishlist action group immediately above the delivery-method accordion without cloning or replacing its nodes.
- Register separate Tampermonkey menu commands for the accessible Shadow DOM settings dialog and the full-screen purchase archive browser.
- Persist only validated known boolean settings. Merge missing settings with defaults and remove storage when every value equals its default.
- Apply saved settings after saving and refreshing the current product page.
- Button status text must not append the generated title.
- Show the purchase-record button only when the page header classification contains `同人`.
- Keep `recordedAt` separate from the optional `purchasedOn`; purchase dates use day precision only.
- Quick-add a first purchase without a confirmation dialog. Default its quantity to one, note and user tags to empty values, and `purchasedOn` to the page publication date when available.
- Store `purchaseDateIsDefault` on each acquisition. Set it only when quick-add uses the page publication date, and clear it after the user touches that date in the editor.
- Use the gear button beside an existing purchase to edit batches, day-precision dates, quantities, notes, and user tags.
- Derive owned quantity from acquisition batches and display quantities greater than one as `✅已购入 ×N`.
- Show purchased buttons in gray and keep successful quick-add silent; retain save and image-archive failure notifications.
- Download covers without copying by default; copy the current composed title only when the persistent `copyTitleOnDownload` setting is enabled.
- Keep official storefront tags separate from user tags and preserve circle comments and staff recommendations independently.
- Use `source + product_id` as the stable product key. Preserve original, composed, and component title values.
- Browser image storage uses IndexedDB Blob records keyed by SHA-256. The default scope stores only a compressed cover thumbnail.
- Local-directory image storage requires an explicitly selected File System Access directory and writes content-addressed images plus per-product JSON. Never request a broad filesystem path automatically.
- Missing scalar metadata uses `null`, missing collections use `[]`, and failed image downloads retain an explicit status.
- Metadata JSON exports never embed image Blob data; imports merge acquisitions by ID instead of overwriting them.
- The archive browser lists purchased products only, paginates at 50 records, and reads image Blob data only for the visible page or selected detail.
- Archive search and filtering operate on loaded product metadata; do not load every image Blob to calculate list statistics.
- Deleting a product record must not immediately delete its content-addressed image Blob or local-directory file because another product may reference the same hash.

Treat changes to these behaviors as product decisions rather than cleanup.

## Metadata and permissions

- Keep `@namespace` under `https://github.com/uyuni-saline`.
- Keep `@homepageURL`, `@supportURL`, `@updateURL`, and `@downloadURL` aligned with this repository.
- Keep the grants required for the settings menu and storage: `GM_listValues`, `GM_registerMenuCommand`, `GM_getValue`, `GM_setValue`, and `GM_deleteValue`.
- Increment `@version` for every released userscript change, using semantic versioning.
- Prefer narrow `@match` entries and retain the runtime URL validation in `getSiteDefinition`.
- `@connect *` currently supports cover images served from changing third-party CDNs. If it is narrowed, verify real cover hosts on both supported Melonbooks detail paths first.
- Avoid third-party `@require` dependencies when browser and userscript APIs are sufficient.

## Development commands

The project requires Node.js but has no npm dependencies.

```bash
node --check melon-archive.user.js
node --test
git diff --check
```

Run all three checks after changing JavaScript, tests, or metadata. Add or update tests whenever pure helpers change.

## Manual verification

Before a release, test currently available product pages for both supported paths:

- Melonbooks `/products/detail.php` path
- Melonbooks `/detail/detail.php` path, if reachable

Confirm the following:

- buttons appear once and in the intended location;
- the Tampermonkey menu opens only one settings dialog, whose save, cancel, reset, backdrop, and Escape interactions work;
- the archive menu opens only one full-screen record browser, and its close, import, export, search, filters, sorting, pagination, and responsive detail interactions work;
- saved settings survive reloads, invalid stored values fall back safely, and a fully default configuration removes its stored value;
- the storefront heading element keeps its original styling while its text becomes the full archive title;
- when enabled, event, circle, author, title, and genre each get one fixed-size button in a vertical group on the right side of the product metadata;
- empty fields display a visually distinct `无{字段}信息` button whose copy action is disabled;
- every field button copies only its normalized field value;
- the full-width bracket option appears only for applicable original titles, follows the primary buttons, uses the saved default, and updates the heading and title field immediately;
- title-format settings independently omit event, circle, author, and genre while always retaining the product title;
- extracted event, circle, author, title, and genre are not duplicated;
- the copy button always copies the title currently shown in the heading; the download button copies it only when the corresponding setting is enabled, and neither appends the title to button text;
- both primary buttons adapt their widths to their current status text;
- when enabled, clicking the main product price, or activating it with Enter or Space, copies digits only and does not affect prices in related-product lists;
- when enabled, the normalized `発行日` appears immediately above `発売日` when the source field is present;
- a cover downloads with a sanitized filename and correct extension;
- busy, success, missing-cover, and download-error states remain understandable;
- keyboard focus and activation work on both buttons;
- when enabled, the original favorite-circle and wishlist controls retain their behavior after moving above the delivery-method accordion.
- the purchase button appears on doujin pages, restores its quantity from IndexedDB, and does not appear for unsupported product categories;
- first-time purchase marking saves immediately with quantity one, blank note/tags, and the publication date as the day-precision purchase date when available;
- the automatic-date flag is present only for the quick-added publication date and is cleared after a manual date edit;
- the gear control appears beside existing purchases and edits repeated batches, dates, quantities, notes, and user tags;
- the archive browser shows purchased products only, lazy-loads visible thumbnails, opens stored details, reuses the purchase editor, opens canonical product URLs, and deletes records without deleting shared image Blob data;
- product records include the three header classifications, official tags, circle comment, staff recommendation, and optional fields without fabricated placeholders;
- browser image modes store the selected scope with SHA-256 deduplication, while directory mode writes only inside the selected directory;
- NowPrinting content is deduplicated even when served from different URLs;
- metadata export/import round-trips and merges different acquisition IDs without embedding image blobs.

Actual storefront HTML can change independently of this repository, so Node tests do not replace this manual verification.

## Change guidelines

- Prefer small selector additions or adapter-specific fallbacks over broad page-wide scraping.
- Resolve relative URLs with `new URL(value, window.location.href)`.
- Avoid collecting both a parent element and its nested children when extracting text; this creates duplicated values.
- Normalize whitespace at data boundaries.
- Preserve Unicode characters in titles and replace only filesystem-unsafe filename characters.
- Do not log extracted product information during normal operation.
- Keep user-visible messages concise and in Simplified Chinese unless localization is added consistently.

## Release checklist

1. Update the userscript version.
2. Run syntax, unit, and whitespace checks.
3. Perform the manual storefront checks that are currently possible.
4. Review metadata URLs and permissions.
5. Summarize user-visible changes in the pull request.
6. After merge, verify that the raw `main` URL opens an installable metadata block.
