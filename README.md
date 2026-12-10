# nihongo

A mobile-friendly Japanese study space built with React, TypeScript, and Vite.

## Get started

```sh
npm install
npm run dev
```

## Flashcards and decks

- Create decks and add cards with English and Spanish meanings, hiragana/katakana, kanji, a reading, and an example sentence.
- Add furigana inline to kanji and Japanese examples with `漢字[かな]` (for example, `食[た]べる`). During study, choose whether readings appear above or below the kanji, or hide them; the preference is saved on this device.
- New decks can use any of 12 coordinated colors. The palette includes the colors used by the bundled starter decks and remains distinct in light and dark themes.
- In **My decks**, browse decks with desktop pagination or a swipeable mobile carousel. Edit deck details without changing its cards or review schedules, or delete a deck after a two-step confirmation. Cards are paginated 10 at a time and can be edited or deleted with confirmation; editing preserves their review schedules.
- Configure a study session by selecting decks, a time limit, and a card count; the setup estimates one minute per card. Optionally include cards that are not due yet; due cards remain first in the queue. Cards rated Again return to the bottom of the current session queue.
- Review by recalling the Japanese before revealing the answer, then rate it Again, Hard, Good, or Easy to schedule the next review. Select multiple decks for a mixed session.
- Decks and review progress are saved in this browser's IndexedDB database. No account or server is required. Existing data in the earlier local-storage format is migrated automatically.
- To install on iPhone, open the deployed HTTPS site in Safari and choose **Share → Add to Home Screen**. The production app shell is cached for offline use; same-origin kanji data and stroke diagrams are cached as they are opened online, so open the Kanji content you need before going offline.
- To install on Android, open the deployed HTTPS site in Chrome, tap **⋮ → Install app** (or **Add to Home screen**), and confirm. Menu wording may vary by browser.
- The app requests persistent browser storage and shows whether the browser granted protection from automatic eviction under **My decks**. Browser storage is still device-local, so export JSON backups regularly; install or data removal can still erase it.
- In **My decks**, export selected decks or the whole library. Import a JSON file or the project starter pack, choose which decks to add, or explicitly replace the entire local library after confirming the destructive action.
- Exported cards include their review schedules, so they can be moved to another device with a file or cloud drive. IndexedDB itself is local to each browser/device.

## Kanji library

- The separate **Kanji** section groups the default library from JLPT N5 through N1, with unclassified kanji afterward. Search ranks exact matches first, and filters are available for JLPT level or school grade. Toggle compact view to show only the characters; results are paged at 48 per page.
- Create kanji-only decks in a dialog, browse each deck separately, and add characters directly from their detail view. Removing a kanji requires confirmation. Export selected decks or import a JSON bundle with merge or confirmed replace options. These decks use their own IndexedDB database and do not change vocabulary flashcards.
- Plan a kanji study session by selecting one or more decks and setting a target character count. Characters are shuffled, and duplicates across selected decks are studied once. Individual decks can still be started directly.
- Select a kanji to open a detail dialog with its readings and meanings alongside the standard KanjiVG stroke-order guide. Draw over the guide with a mouse, touch, or stylus; the optional Kaisho form is available when that SVG variant exists. Expand **Vocabulary and usage** to see common example words and their readings and definitions; the same list is available during study. The library heading and deck-creation button are hidden while a study session is active.
- `public/kanji/kanjis.json` is the compact kanji-only index used in the browser. `public/kanji/words/` contains small, lazily loaded shards with up to 12 frequency-ranked examples per kanji. `public/kanji/svg/` contains the KanjiVG diagrams. The full kanjiapi.dev source is kept as `data/kanji/kanjiapi_full.json.zip` outside `public`, so it is not copied into the published site. The extracted `public/kanji/kanjiapi_full.json` is git-ignored; `npm run build:kanji-index` reads the ZIP directly to regenerate the compact assets. The app itself does not load the source archive.
- KanjiAPI.dev data: <https://kanjiapi.dev/>. KanjiVG stroke diagrams are distributed under CC BY-SA 3.0 and require attribution to KanjiVG: <http://kanjivg.tagaini.net/>.

Deck bundles use a `version` field and a `decks` array. Each deck contains its name, description, color, and cards. Imported files are checked before the preview appears. The project starter JSON lives at `public/decks/beginner-starter.json`; replace it with a bundle you have permission to use to load your own study material.

The starter pack contains original beginner vocabulary and is not copied from a textbook. The app can import user-provided lesson decks, but does not include Minna no Nihongo's copyrighted vocabulary, example sentences, or lesson content.

## Project scripts

- `npm run dev` — start the local development server
- `npm run build` — type-check and create a production build
- `npm run deploy` — build and publish the site to the `gh-pages` branch
- `npm run build:kanji-index` — regenerate the compact browser index from `data/kanji/kanjiapi_full.json.zip`
- `npm run lint` — run ESLint
- `npm run preview` — preview the production build
