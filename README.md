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
- Configure a study session by selecting decks, a time limit, and a card count; the setup estimates one minute per card. Due cards are prioritized by their `dueAt` schedule, and cards rated Again return to the bottom of the current session queue.
- Review by recalling the Japanese before revealing the answer, then rate it Again, Hard, Good, or Easy to schedule the next review. Select multiple decks for a mixed session.
- Decks and review progress are saved in this browser's IndexedDB database. No account or server is required. Existing data in the earlier local-storage format is migrated automatically.
- In **My decks**, export selected decks or the whole library. Import a JSON file or the project starter pack, choose which decks to add, or explicitly replace the entire local library after confirming the destructive action.
- Exported cards include their review schedules, so they can be moved to another device with a file or cloud drive. IndexedDB itself is local to each browser/device.

Deck bundles use a `version` field and a `decks` array. Each deck contains its name, description, color, and cards. Imported files are checked before the preview appears. The project starter JSON lives at `public/decks/beginner-starter.json`; replace it with a bundle you have permission to use to load your own study material.

The starter pack contains original beginner vocabulary and is not copied from a textbook. The app can import user-provided lesson decks, but does not include Minna no Nihongo's copyrighted vocabulary, example sentences, or lesson content.

## Project scripts

- `npm run dev` — start the local development server
- `npm run build` — type-check and create a production build
- `npm run lint` — run ESLint
- `npm run preview` — preview the production build
