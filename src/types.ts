export type Flashcard = {
  id: string
  english: string
  spanish: string
  kana: string
  kanji: string
  reading: string
  example: string
  exampleTranslation: string
  dueAt: number
  interval: number
  repetitions: number
}

export type Deck = {
  id: string
  name: string
  description: string
  color: string
  cards: Flashcard[]
}

export type AppData = {
  decks: Deck[]
  studiedToday: number
  lastStudyDate: string
  studyDates: string[]
}

export type StudyCardRef = {
  deckId: string
  cardId: string
}
