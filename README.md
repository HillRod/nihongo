# nihongo

A mobile-friendly Japanese study space built with React, TypeScript, and Vite.

## Get started

```sh
npm install
npm run dev
```

## Flashcards and decks

- Create decks and add cards with English and Spanish meanings, hiragana/katakana, kanji, a reading, and an example sentence.
- Review by recalling the Japanese before revealing the answer, then rate it Again, Hard, Good, or Easy to schedule the next review.
- Decks and daily review counts are saved in this browser using local storage. No account or server is required.
- Use **My decks → Export JSON** to back up all decks, or **Import** to add decks from a Nihongo JSON export.

An exported file contains a `version` field and a `decks` array. Each deck contains its name, description, color, and cards. Imported files are checked for the required deck and card fields before being added.

## Project scripts

- `npm run dev` — start the local development server
- `npm run build` — type-check and create a production build
- `npm run lint` — run ESLint
- `npm run preview` — preview the production build
