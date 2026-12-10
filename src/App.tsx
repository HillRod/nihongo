import { useEffect, useMemo, useRef, useState } from 'react'
import { loadStoredData, requestPersistentStorage, saveStoredData } from './storage'
import type { AppData, Deck, Flashcard, StudyCardRef } from './types'
import KanjiModule from './KanjiModule'
import './App.css'

const today = () => new Date().toISOString().slice(0, 10)
const createId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
const DECKS_PER_PAGE = 3
const CARDS_PER_PAGE = 10
type FuriganaMode = 'above' | 'below' | 'hidden'
type PersistenceStatus = 'checking' | 'persistent' | 'best-effort' | 'unsupported' | 'error'
const deckColors = [
  { value: 'coral', label: 'Coral' },
  { value: 'lavender', label: 'Lavender' },
  { value: 'mint', label: 'Mint' },
  { value: 'blue', label: 'Blue' },
  { value: 'teal', label: 'Teal' },
  { value: 'purple', label: 'Purple' },
  { value: 'orange', label: 'Orange' },
  { value: 'red', label: 'Red' },
  { value: 'green', label: 'Green' },
  { value: 'pink', label: 'Pink' },
  { value: 'yellow', label: 'Yellow' },
  { value: 'slate', label: 'Slate' },
] as const

function FuriganaText({ text, mode = 'above' }: { text: string; mode?: FuriganaMode }) {
  const parts: React.ReactNode[] = []
  const pattern = /([\p{Script=Han}]+)\[([^\]]+)\]/gu
  let lastIndex = 0
  let match = pattern.exec(text)
  while (match) {
    if (match.index > lastIndex) parts.push(text.slice(lastIndex, match.index))
    parts.push(<ruby key={match.index}>{match[1]}<rt>{match[2]}</rt></ruby>)
    lastIndex = pattern.lastIndex
    match = pattern.exec(text)
  }
  if (lastIndex < text.length) parts.push(text.slice(lastIndex))
  return <span className={`furigana-text furigana-${mode}`}>{parts.length ? parts : text}</span>
}

const makeCard = (
  english: string,
  spanish: string,
  kana: string,
  kanji = '',
  reading = '',
  example = '',
  exampleTranslation = '',
): Flashcard => ({
  id: createId(),
  english,
  spanish,
  kana,
  kanji,
  reading,
  example,
  exampleTranslation,
  dueAt: 0,
  interval: 0,
  repetitions: 0,
})

const initialData: AppData = {
  decks: [
    {
      id: 'daily-essentials',
      name: 'Daily essentials',
      description: 'Everyday words to get you talking',
      color: 'coral',
      cards: [
        makeCard('To eat', 'Comer', 'たべる', '食[た]べる', 'taberu', 'すしを食[た]べます。', 'Como sushi.'),
        makeCard('Water', 'Agua', 'みず', '水[みず]', 'mizu', '水[みず]をください。', 'Agua, por favor.'),
        makeCard('Thank you', 'Gracias', 'ありがとう', '', 'arigatō', 'ありがとうございます。', 'Muchas gracias.'),
        makeCard('Friend', 'Amigo / amiga', 'ともだち', '友達', 'tomodachi', '友達と話します。', 'Hablo con un amigo.'),
        makeCard('To go', 'Ir', 'いく', '行く', 'iku', '学校に行きます。', 'Voy a la escuela.'),
        makeCard('Delicious', 'Delicioso', 'おいしい', '美味しい', 'oishii', 'このラーメンはおいしいです。', 'Este ramen está delicioso.'),
        makeCard('Today', 'Hoy', 'きょう', '今日', 'kyō', '今日はいい天気です。', 'Hoy hace buen tiempo.'),
        makeCard('Book', 'Libro', 'ほん', '本', 'hon', '本を読みます。', 'Leo un libro.'),
      ],
    },
    {
      id: 'hiragana-basics',
      name: 'Hiragana basics',
      description: 'Your first steps with the alphabet',
      color: 'lavender',
      cards: [
        makeCard('a', 'a', 'あ'), makeCard('i', 'i', 'い'), makeCard('u', 'u', 'う'),
        makeCard('e', 'e', 'え'), makeCard('o', 'o', 'お'),
      ],
    },
    {
      id: 'useful-phrases',
      name: 'Useful phrases',
      description: 'Little phrases, big conversations',
      color: 'mint',
      cards: [
        makeCard('Good morning', 'Buenos días', 'おはようございます', '', 'ohayō gozaimasu'),
        makeCard('Excuse me', 'Disculpe / perdón', 'すみません', '', 'sumimasen'),
        makeCard('I understand', 'Entiendo', 'わかります', '分かります', 'wakarimasu'),
      ],
    },
  ],
  studiedToday: 0,
  lastStudyDate: today(),
  studyDates: [],
}

function isImportedDeck(value: unknown): value is Deck {
  if (typeof value !== 'object' || value === null) return false
  const deck = value as Record<string, unknown>
  return (
    typeof deck.id === 'string' &&
    typeof deck.name === 'string' &&
    typeof deck.description === 'string' &&
    typeof deck.color === 'string' &&
    Array.isArray(deck.cards) &&
    deck.cards.every((value) => {
      if (typeof value !== 'object' || value === null) return false
      const card = value as Record<string, unknown>
      return (
        typeof card.id === 'string' &&
        typeof card.english === 'string' &&
        typeof card.spanish === 'string' &&
        typeof card.kana === 'string' &&
        typeof card.kanji === 'string' &&
        typeof card.reading === 'string' &&
        typeof card.example === 'string' &&
        typeof card.exampleTranslation === 'string' &&
        typeof card.dueAt === 'number' &&
        typeof card.interval === 'number' &&
        typeof card.repetitions === 'number'
      )
    })
  )
}

function parseDeckBundle(value: unknown): Deck[] {
  if (typeof value !== 'object' || value === null || !('decks' in value) || !Array.isArray(value.decks)) {
    throw new Error('Choose a Nihongo deck JSON file with a decks array.')
  }
  const candidates: unknown[] = value.decks
  if (candidates.length === 0 || !candidates.every(isImportedDeck)) {
    throw new Error('This file contains an invalid deck or card. No decks were imported.')
  }
  const ids = new Set<string>()
  return candidates.map((deck) => {
    const id = ids.has(deck.id) ? createId() : deck.id
    ids.add(id)
    return { ...deck, id }
  })
}

const iconPaths: Record<string, React.ReactNode> = {
  home: <><path d="m3 10 9-7 9 7" /><path d="M5 9v11h14V9M9 20v-6h6v6" /></>,
  cards: <><rect x="3" y="5" width="14" height="15" rx="2" /><path d="M7 3h12a2 2 0 0 1 2 2v12M7 10h6M7 14h6" /></>,
  layers: <><path d="m12 3 9 5-9 5-9-5 9-5Z" /><path d="m3 12 9 5 9-5M3 16l9 5 9-5" /></>,
  chart: <><path d="M3 3v18h18" /><path d="m8 14 4-4 4 3 5-7" /></>,
  kanji: <><path d="M4 5h16M8 3v4m8-4v4M5 10h14M8 14h8m-8 4h5" /><path d="M7 10v10m10-10v10" /></>,
  settings: <><circle cx="12" cy="12" r="3" /><path d="m19.4 15 .1.1 1.4 1.1-1.4 2.4-1.7-.7a8 8 0 0 1-1.7 1l-.3 1.8h-2.8l-.3-1.8a8 8 0 0 1-1.7-1l-1.7.7-1.4-2.4L7.3 15a8 8 0 0 1 0-2l-1.4-1.1 1.4-2.4 1.7.7a8 8 0 0 1 1.7-1l.3-1.8h2.8l.3 1.8a8 8 0 0 1 1.7 1l1.7-.7 1.4 2.4-1.4 1.1a8 8 0 0 1-.1 2Z" /></>,
  plus: <><path d="M12 5v14M5 12h14" /></>,
  arrow: <><path d="M7 17 17 7M7 7h10v10" /></>,
  chevron: <path d="m9 18 6-6-6-6" />,
  back: <><path d="m15 18-6-6 6-6" /><path d="M9 12h11" /></>,
  shuffle: <><path d="m18 14 4 4-4 4M18 2l4 4-4 4M2 18h2.5a5 5 0 0 0 4-2l7-10a5 5 0 0 1 4-2H22M2 6h2.5a5 5 0 0 1 4 2l1 1M14 15l1.5 2a5 5 0 0 0 4 2H22" /></>,
  close: <><path d="m18 6-12 12M6 6l12 12" /></>,
  edit: <><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z" /></>,
  trash: <><path d="M3 6h18M8 6V4h8v2m3 0-1 14H6L5 6m5 4v6m4-6v6" /></>,
  upload: <><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12" /></>,
  download: <><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3" /></>,
  check: <path d="m5 12 4 4L19 6" />,
  spark: <><path d="m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3Z" /><path d="m19 14 .9 2.1L22 17l-2.1.9L19 20l-.9-2.1L16 17l2.1-.9L19 14Z" /></>,
  sun: <><circle cx="12" cy="12" r="4" /><path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" /></>,
  moon: <path d="M20.9 13A9 9 0 0 1 11 3.1 9 9 0 1 0 20.9 13Z" />,
}

function Icon({ name, size = 20 }: { name: string; size?: number }) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{iconPaths[name]}</svg>
}

function App() {
  const [data, setData] = useState<AppData>(initialData)
  const [dataReady, setDataReady] = useState(false)
  const [storageError, setStorageError] = useState('')
  const [persistenceStatus, setPersistenceStatus] = useState<PersistenceStatus>('checking')
  const [theme, setTheme] = useState<'light' | 'dark'>(() => localStorage.getItem('nihongo-theme') === 'dark' ? 'dark' : 'light')
  const [furiganaMode, setFuriganaMode] = useState<FuriganaMode>(() => {
    const savedMode = localStorage.getItem('nihongo-furigana-mode')
    return savedMode === 'below' || savedMode === 'hidden' ? savedMode : 'above'
  })
  const [romajiHidden, setRomajiHidden] = useState(() => localStorage.getItem('nihongo-romaji-hidden') === 'true')
  const [now, setNow] = useState(() => Date.now())
  const [activeNav, setActiveNav] = useState('Overview')
  const [selectedDeckId, setSelectedDeckId] = useState(data.decks[0]?.id ?? '')
  const [selectedStudyDeckIds, setSelectedStudyDeckIds] = useState<string[]>(initialData.decks[0] ? [initialData.decks[0].id] : [])
  const [deckPage, setDeckPage] = useState(0)
  const [cardPage, setCardPage] = useState(0)
  const [isStudying, setIsStudying] = useState(false)
  const [isFlipped, setIsFlipped] = useState(false)
  const [cardIndex, setCardIndex] = useState(0)
  const [studyQueue, setStudyQueue] = useState<StudyCardRef[]>([])
  const [includeNotDueCards, setIncludeNotDueCards] = useState(false)
  const [studyDurationMinutes, setStudyDurationMinutes] = useState(10)
  const [studyCardLimit, setStudyCardLimit] = useState(10)
  const [sessionEndsAt, setSessionEndsAt] = useState<number | null>(null)
  const [remainingSeconds, setRemainingSeconds] = useState(0)
  const [showDeckForm, setShowDeckForm] = useState(false)
  const [deckBeingEdited, setDeckBeingEdited] = useState<Deck | null>(null)
  const [deckPendingDelete, setDeckPendingDelete] = useState<Deck | null>(null)
  const [confirmDeckDelete, setConfirmDeckDelete] = useState(false)
  const [showCardForm, setShowCardForm] = useState(false)
  const [cardBeingEdited, setCardBeingEdited] = useState<Flashcard | null>(null)
  const [cardPendingDelete, setCardPendingDelete] = useState<Flashcard | null>(null)
  const [showExportModal, setShowExportModal] = useState(false)
  const [showImportModal, setShowImportModal] = useState(false)
  const [exportSelectedIds, setExportSelectedIds] = useState<string[]>([])
  const [importPreview, setImportPreview] = useState<Deck[]>([])
  const [importSelectedIds, setImportSelectedIds] = useState<string[]>([])
  const [importMode, setImportMode] = useState<'merge' | 'replace'>('merge')
  const [confirmReplace, setConfirmReplace] = useState(false)
  const [notice, setNotice] = useState('')
  const importRef = useRef<HTMLInputElement>(null)
  const deckCarouselRef = useRef<HTMLDivElement>(null)
  const deckCarouselScrollTimer = useRef<number | null>(null)

  useEffect(() => {
    let active = true
    loadStoredData(initialData).then((restored) => {
      if (!active) return
      const currentData = {
        ...restored,
        studiedToday: restored.lastStudyDate === today() ? restored.studiedToday : 0,
        lastStudyDate: today(),
      }
      setData(currentData)
      setSelectedDeckId(currentData.decks[0]?.id ?? '')
      setSelectedStudyDeckIds(currentData.decks[0] ? [currentData.decks[0].id] : [])
      setDataReady(true)
    }).catch((error: unknown) => {
      if (active) setStorageError(error instanceof Error ? error.message : 'Could not load the local study database.')
    })
    return () => { active = false }
  }, [])

  useEffect(() => {
    if (!dataReady) return
    let active = true
    saveStoredData(data).then(() => {
      if (active) setStorageError('')
    }).catch((error: unknown) => {
      if (active) setStorageError(error instanceof Error ? error.message : 'Could not save your study data.')
    })
    return () => { active = false }
  }, [data, dataReady])

  useEffect(() => {
    if (!dataReady) return
    let active = true
    requestPersistentStorage().then((persistent) => {
      if (!active) return
      setPersistenceStatus(persistent === null ? 'unsupported' : persistent ? 'persistent' : 'best-effort')
    }).catch((error: unknown) => {
      if (!active) return
      console.error('Could not request persistent browser storage.', error)
      setPersistenceStatus('error')
    })
    return () => { active = false }
  }, [dataReady])

  useEffect(() => {
    localStorage.setItem('nihongo-theme', theme)
    document.documentElement.dataset.theme = theme
    const themeColor = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')
    if (themeColor) themeColor.content = theme === 'dark' ? '#141318' : '#fbfaf8'
  }, [theme])

  useEffect(() => {
    localStorage.setItem('nihongo-furigana-mode', furiganaMode)
  }, [furiganaMode])

  useEffect(() => {
    localStorage.setItem('nihongo-romaji-hidden', String(romajiHidden))
  }, [romajiHidden])

  useEffect(() => () => {
    if (deckCarouselScrollTimer.current !== null) window.clearTimeout(deckCarouselScrollTimer.current)
  }, [])

  useEffect(() => {
    if (!isStudying || sessionEndsAt === null) return
    const updateRemaining = () => {
      const remaining = Math.max(0, Math.ceil((sessionEndsAt - Date.now()) / 1000))
      setRemainingSeconds(remaining)
      if (remaining === 0) {
        setIsStudying(false)
        setNotice('Time is up. Your reviewed cards have been saved.')
      }
    }
    updateRemaining()
    const timer = window.setInterval(updateRemaining, 1000)
    return () => window.clearInterval(timer)
  }, [isStudying, sessionEndsAt])

  const selectedDeck = data.decks.find((deck) => deck.id === selectedDeckId) ?? data.decks[0]
  const selectedDeckIndex = selectedDeck ? data.decks.findIndex((deck) => deck.id === selectedDeck.id) : -1
  const deckPageCount = Math.ceil(data.decks.length / DECKS_PER_PAGE)
  const currentDeckPage = Math.min(deckPage, Math.max(0, deckPageCount - 1))
  const visibleDecks = data.decks.slice(currentDeckPage * DECKS_PER_PAGE, (currentDeckPage + 1) * DECKS_PER_PAGE)
  const cardPageCount = selectedDeck ? Math.ceil(selectedDeck.cards.length / CARDS_PER_PAGE) : 0
  const currentCardPage = Math.min(cardPage, Math.max(0, cardPageCount - 1))
  const selectedStudyDecks = data.decks.filter((deck) => selectedStudyDeckIds.includes(deck.id))
  const allCards = data.decks.flatMap((deck) => deck.cards.map((card) => ({ ...card, deckId: deck.id })))
  const dueCount = allCards.filter((card) => card.dueAt <= now).length
  const selectedStudyCards = selectedStudyDecks.flatMap((deck) => deck.cards.map((card) => ({ ...card, deckId: deck.id })))
  const selectedDueCount = selectedStudyCards.filter((card) => card.dueAt <= now).length
  const eligibleStudyCount = includeNotDueCards || selectedDueCount === 0 ? selectedStudyCards.length : selectedDueCount
  const sessionCardCount = Math.min(studyCardLimit, eligibleStudyCount)
  const reviewedCount = data.lastStudyDate === today() ? data.studiedToday : 0
  const studyDateSet = useMemo(() => new Set(data.studyDates), [data.studyDates])
  const streakCount = useMemo(() => {
    const cursor = new Date(now)
    cursor.setUTCHours(0, 0, 0, 0)
    if (!studyDateSet.has(cursor.toISOString().slice(0, 10))) cursor.setUTCDate(cursor.getUTCDate() - 1)
    let count = 0
    while (studyDateSet.has(cursor.toISOString().slice(0, 10))) {
      count += 1
      cursor.setUTCDate(cursor.getUTCDate() - 1)
    }
    return count
  }, [now, studyDateSet])
  const weekDays = useMemo(() => {
    const monday = new Date(now)
    monday.setUTCHours(0, 0, 0, 0)
    monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7))
    return Array.from({ length: 7 }, (_, index) => {
      const date = new Date(monday)
      date.setUTCDate(monday.getUTCDate() + index)
      return {
        key: date.toISOString().slice(0, 10),
        label: date.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' }).slice(0, 1),
      }
    })
  }, [now])
  const todayLabel = useMemo(() => new Date(now).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' }), [now])
  const currentRef = studyQueue[cardIndex]
  const currentDeck = data.decks.find((deck) => deck.id === currentRef?.deckId)
  const currentCard = currentDeck?.cards.find((card) => card.id === currentRef?.cardId)
  const averageMastery = useMemo(() => {
    if (!allCards.length) return 0
    return Math.round(allCards.reduce((sum, card) => sum + Math.min(card.repetitions * 12, 100), 0) / allCards.length)
  }, [allCards])

  useEffect(() => {
    const scrollToSelectedDeck = () => {
      const carousel = deckCarouselRef.current
      if (!carousel || !selectedDeckId || !window.matchMedia('(max-width: 600px)').matches) return
      const card = Array.from(carousel.querySelectorAll<HTMLElement>('[data-deck-id]'))
        .find((item) => item.dataset.deckId === selectedDeckId)
      if (!card) return
      const cardBounds = card.getBoundingClientRect()
      const carouselBounds = carousel.getBoundingClientRect()
      const offset = cardBounds.left + cardBounds.width / 2 - (carouselBounds.left + carousel.clientWidth / 2)
      if (Math.abs(offset) > 5) carousel.scrollBy({ left: offset, behavior: 'smooth' })
    }
    scrollToSelectedDeck()
    window.addEventListener('resize', scrollToSelectedDeck)
    return () => window.removeEventListener('resize', scrollToSelectedDeck)
  }, [selectedDeckId, activeNav, data.decks.length])

  const selectLibraryDeck = (deck: Deck) => {
    const index = data.decks.findIndex((item) => item.id === deck.id)
    setSelectedDeckId(deck.id)
    setCardPage(0)
    if (index >= 0) setDeckPage(Math.floor(index / DECKS_PER_PAGE))
  }

  const handleDeckCarouselScroll = (event: React.UIEvent<HTMLDivElement>) => {
    if (deckCarouselScrollTimer.current !== null) window.clearTimeout(deckCarouselScrollTimer.current)
    const carousel = event.currentTarget
    deckCarouselScrollTimer.current = window.setTimeout(() => {
      const center = carousel.getBoundingClientRect().left + carousel.clientWidth / 2
      const nearestCard = Array.from(carousel.querySelectorAll<HTMLElement>('[data-deck-id]'))
        .reduce<HTMLElement | null>((nearest, card) => {
          if (!nearest) return card
          const nearestCenter = nearest.getBoundingClientRect().left + nearest.clientWidth / 2
          const cardCenter = card.getBoundingClientRect().left + card.clientWidth / 2
          return Math.abs(cardCenter - center) < Math.abs(nearestCenter - center) ? card : nearest
        }, null)
      const deckId = nearestCard?.dataset.deckId
      if (!deckId) return
      const index = data.decks.findIndex((deck) => deck.id === deckId)
      setSelectedDeckId(deckId)
      setCardPage(0)
      if (index >= 0) setDeckPage(Math.floor(index / DECKS_PER_PAGE))
    }, 100)
  }

  const openStudy = (deck?: Deck) => {
    const target = deck ?? selectedDeck
    if (!target) {
      setNotice('Create or import a deck before starting a study session.')
      return
    }
    selectLibraryDeck(target)
    setSelectedStudyDeckIds([target.id])
    setActiveNav('Flashcards')
  }

  const startStudyWithDecks = (deckIds: string[], cardLimit = studyCardLimit, durationMinutes = studyDurationMinutes) => {
    const decks = data.decks.filter((deck) => deckIds.includes(deck.id))
    const cards = decks.flatMap((deck) => deck.cards.map((card) => ({ deckId: deck.id, cardId: card.id, dueAt: card.dueAt })))
    if (cards.length === 0) {
      setNotice('Choose at least one deck that contains cards to study.')
      return
    }
    const currentTime = Date.now()
    const dueCards = cards.filter((card) => card.dueAt <= currentTime)
    const cardsToStudy = includeNotDueCards || dueCards.length === 0 ? cards : dueCards
    const queue = cardsToStudy
      .sort((a, b) => {
        const aIsDue = a.dueAt <= currentTime
        const bIsDue = b.dueAt <= currentTime
        if (aIsDue !== bIsDue) return aIsDue ? -1 : 1
        return a.dueAt - b.dueAt || Math.random() - 0.5
      })
      .slice(0, cardLimit)
      .map(({ deckId, cardId }) => ({ deckId, cardId }))
    if (queue.length === 0) {
      setNotice('There are no cards available in the selected decks.')
      return
    }
    setSelectedStudyDeckIds(decks.map((deck) => deck.id))
    if (decks.length === 1) selectLibraryDeck(decks[0])
    setStudyQueue(queue)
    setCardIndex(0)
    setIsFlipped(false)
    setSessionEndsAt(Date.now() + durationMinutes * 60 * 1000)
    setRemainingSeconds(durationMinutes * 60)
    setIsStudying(true)
    setActiveNav('Flashcards')
  }

  const rateCard = (rating: 'again' | 'hard' | 'good' | 'easy') => {
    if (!currentDeck || !currentCard || !currentRef) return
    const reviewTime = Date.now()
    const days = { again: 0, hard: Math.max(1, currentCard.interval || 1), good: Math.max(3, currentCard.interval * 2 || 3), easy: Math.max(7, currentCard.interval * 3 || 7) }
    const interval = days[rating]
    setNow(reviewTime)
    setData((current) => ({
      ...current,
      studiedToday: current.lastStudyDate === today() ? current.studiedToday + 1 : 1,
      lastStudyDate: today(),
      studyDates: [...new Set([...current.studyDates, today()])],
      decks: current.decks.map((deck) => deck.id !== currentDeck.id ? deck : {
        ...deck,
        cards: deck.cards.map((card) => card.id !== currentCard.id ? card : {
          ...card,
          interval,
          repetitions: rating === 'again' ? 0 : card.repetitions + 1,
          dueAt: reviewTime + interval * 24 * 60 * 60 * 1000,
        }),
      }),
    }))
    const nextQueue = rating === 'again' ? [...studyQueue, currentRef] : studyQueue
    setStudyQueue(nextQueue)
    setIsFlipped(false)
    if (cardIndex + 1 >= nextQueue.length) {
      setIsStudying(false)
      setNotice('Session complete. Great work showing up for your Japanese today!')
    } else {
      setCardIndex((index) => index + 1)
    }
  }

  const openNewDeckForm = () => {
    setDeckBeingEdited(null)
    setShowDeckForm(true)
  }

  const openDeckEditor = (deck: Deck) => {
    setDeckBeingEdited(deck)
    setShowDeckForm(true)
  }

  const saveDeck = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const name = String(form.get('name') ?? '').trim()
    if (!name) return
    const description = String(form.get('description') ?? '').trim()
    const color = String(form.get('color') ?? 'purple')
    if (deckBeingEdited) {
      setData((current) => ({
        ...current,
        decks: current.decks.map((deck) => deck.id !== deckBeingEdited.id
          ? deck
          : { ...deck, name, description, color }),
      }))
    } else {
      const deck: Deck = {
        id: createId(),
        name,
        description: description || 'A little more Japanese, one card at a time',
        color,
        cards: [],
      }
      setData((current) => ({ ...current, decks: [...current.decks, deck] }))
      setSelectedDeckId(deck.id)
      setDeckPage(Math.floor(data.decks.length / DECKS_PER_PAGE))
      setCardPage(0)
    }
    setShowDeckForm(false)
    setDeckBeingEdited(null)
    setActiveNav('My decks')
  }

  const requestDeckDelete = (deck: Deck) => {
    setDeckPendingDelete(deck)
    setConfirmDeckDelete(false)
  }

  const cancelDeckDelete = () => {
    setDeckPendingDelete(null)
    setConfirmDeckDelete(false)
  }

  const deleteDeck = () => {
    if (!deckPendingDelete || !confirmDeckDelete) return
    const remainingDecks = data.decks.filter((deck) => deck.id !== deckPendingDelete.id)
    setData((current) => ({ ...current, decks: current.decks.filter((deck) => deck.id !== deckPendingDelete.id) }))
    setSelectedStudyDeckIds((current) => current.filter((id) => id !== deckPendingDelete.id))
    if (selectedDeckId === deckPendingDelete.id) {
      const nextDeck = remainingDecks[0]
      setSelectedDeckId(nextDeck?.id ?? '')
      setDeckPage(nextDeck ? Math.floor(data.decks.findIndex((deck) => deck.id === nextDeck.id) / DECKS_PER_PAGE) : 0)
      setCardPage(0)
    } else {
      setDeckPage((page) => Math.min(page, Math.max(0, Math.ceil(remainingDecks.length / DECKS_PER_PAGE) - 1)))
    }
    setNotice(`Deleted "${deckPendingDelete.name}" and its ${deckPendingDelete.cards.length} cards.`)
    cancelDeckDelete()
  }

  const openNewCardForm = () => {
    setCardBeingEdited(null)
    setShowCardForm(true)
  }

  const openCardEditor = (card: Flashcard) => {
    setCardBeingEdited(card)
    setShowCardForm(true)
  }

  const saveCard = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!selectedDeck) return
    const form = new FormData(event.currentTarget)
    const details = {
      english: String(form.get('english') ?? '').trim(),
      spanish: String(form.get('spanish') ?? '').trim(),
      kana: String(form.get('kana') ?? '').trim(),
      kanji: String(form.get('kanji') ?? '').trim(),
      reading: String(form.get('reading') ?? '').trim(),
      example: String(form.get('example') ?? '').trim(),
      exampleTranslation: String(form.get('exampleTranslation') ?? '').trim(),
    }
    if (!details.english || !details.kana) return
    const card = cardBeingEdited ? { ...cardBeingEdited, ...details } : makeCard(
      details.english,
      details.spanish,
      details.kana,
      details.kanji,
      details.reading,
      details.example,
      details.exampleTranslation,
    )
    setData((current) => ({
      ...current,
      decks: current.decks.map((deck) => deck.id !== selectedDeck.id ? deck : {
        ...deck,
        cards: cardBeingEdited
          ? deck.cards.map((existing) => existing.id === card.id ? card : existing)
          : [...deck.cards, card],
      }),
    }))
    if (!cardBeingEdited) setCardPage(Math.floor(selectedDeck.cards.length / CARDS_PER_PAGE))
    setShowCardForm(false)
    setCardBeingEdited(null)
  }

  const deleteCard = () => {
    if (!selectedDeck || !cardPendingDelete) return
    const remainingCount = selectedDeck.cards.length - 1
    const lastPage = Math.max(0, Math.ceil(remainingCount / CARDS_PER_PAGE) - 1)
    setData((current) => ({
      ...current,
      decks: current.decks.map((deck) => deck.id !== selectedDeck.id ? deck : {
        ...deck,
        cards: deck.cards.filter((card) => card.id !== cardPendingDelete.id),
      }),
    }))
    setCardPage((page) => Math.min(page, lastPage))
    setCardPendingDelete(null)
    setNotice('Flashcard deleted.')
  }

  const exportDecks = () => {
    const decks = data.decks.filter((deck) => exportSelectedIds.includes(deck.id))
    if (decks.length === 0) {
      setNotice('Select at least one deck to export.')
      return
    }
    const blob = new Blob([JSON.stringify({ version: 1, exportedAt: new Date().toISOString(), decks }, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `nihongo-decks-${decks.length === data.decks.length ? 'all' : 'selected'}.json`
    document.body.append(link)
    link.click()
    link.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    setShowExportModal(false)
    setNotice(`Exported ${decks.length} ${decks.length === 1 ? 'deck' : 'decks'} as JSON.`)
  }

  const beginImport = (decks: Deck[]) => {
    setImportPreview(decks)
    setImportSelectedIds(decks.map((deck) => deck.id))
    setImportMode('merge')
    setConfirmReplace(false)
    setShowImportModal(true)
  }

  const importDecks = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file) return
    try {
      beginImport(parseDeckBundle(JSON.parse(await file.text()) as unknown))
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'The selected file could not be imported.')
    }
    event.target.value = ''
  }

  const importProjectDecks = async () => {
    try {
      const response = await fetch(`${import.meta.env.BASE_URL}decks/beginner-starter.json`)
      if (!response.ok) throw new Error(`Could not load the project deck file (HTTP ${response.status}).`)
      beginImport(parseDeckBundle(await response.json() as unknown))
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'The project deck file could not be loaded.')
    }
  }

  const applyImport = () => {
    const selected = importPreview.filter((deck) => importSelectedIds.includes(deck.id))
    if (selected.length === 0) {
      setNotice('Select at least one deck to import.')
      return
    }
    if (importMode === 'replace' && !confirmReplace) return

    const existingIds = new Set(importMode === 'merge' ? data.decks.map((deck) => deck.id) : [])
    const imported = selected.map((deck) => {
      const id = existingIds.has(deck.id) ? createId() : deck.id
      existingIds.add(id)
      return { ...deck, id }
    })

    setData((current) => importMode === 'replace'
      ? { ...current, decks: imported, studiedToday: 0, lastStudyDate: today(), studyDates: [] }
      : { ...current, decks: [...current.decks, ...imported] })
    setSelectedDeckId(imported[0].id)
    setDeckPage(importMode === 'replace' ? 0 : Math.floor(data.decks.length / DECKS_PER_PAGE))
    setCardPage(0)
    setSelectedStudyDeckIds(imported.map((deck) => deck.id))
    setImportPreview([])
    setShowImportModal(false)
    setNotice(`${importMode === 'replace' ? 'Replaced your library with' : 'Imported'} ${imported.length} ${imported.length === 1 ? 'deck' : 'decks'}.`)
  }

  const toggleStudyDeck = (deckId: string) => {
    setSelectedStudyDeckIds((current) => current.includes(deckId) ? current.filter((id) => id !== deckId) : [...current, deckId])
  }

  const selectNav = (label: string) => {
    setActiveNav(label)
    setIsStudying(false)
  }

  if (!dataReady) {
    return (
      <main className="storage-error-screen">
        <div className="storage-message" role={storageError ? 'alert' : 'status'}>
          <div className="eyebrow">YOUR PRIVATE STUDY SPACE</div>
          <h1>{storageError ? 'Could not open your library.' : 'Opening your library…'}</h1>
          <p>{storageError || 'Loading your decks from this device.'}</p>
          {storageError && <button className="primary-button" onClick={() => window.location.reload()}>Try again</button>}
        </div>
      </main>
    )
  }

  return (
    <div className="app-shell" data-theme={theme}>
      {storageError && <div className="storage-error" role="alert">{storageError}</div>}
      <aside className="sidebar">
        <a className="brand" href="#" onClick={() => selectNav('Overview')} aria-label="Nihongo home">
          <span className="brand-mark"><span>日</span></span>
          <span className="brand-name">nihongo<span className="brand-period">.</span></span>
        </a>
        <div className="sidebar-label">YOUR SPACE</div>
        <nav className="main-nav" aria-label="Main navigation">
          {[
            ['Overview', 'home'], ['Flashcards', 'cards'], ['My decks', 'layers'], ['Kanji', 'kanji'], ['Progress', 'chart'],
          ].map(([label, icon]) => (
            <button key={label} aria-label={label} title={label} className={`nav-item ${activeNav === label ? 'active' : ''}`} onClick={() => selectNav(label)}>
              <Icon name={icon} size={19} /><span>{label}</span>
              {label === 'Flashcards' && <span className="nav-count">{dueCount}</span>}
            </button>
          ))}
        </nav>
        <div className="sidebar-decks-heading"><span className="sidebar-label">YOUR DECKS</span><button aria-label="Create a deck" className="tiny-add" onClick={openNewDeckForm}><Icon name="plus" size={16} /></button></div>
        <div className="sidebar-decks">
          {data.decks.slice(0, 4).map((deck) => (
            <button key={deck.id} className={`deck-link ${selectedDeckId === deck.id ? 'chosen' : ''}`} onClick={() => { selectLibraryDeck(deck); selectNav('My decks') }}>
              <span className={`deck-dot ${deck.color}`} />{deck.name}<span className="deck-link-count">{deck.cards.length}</span>
            </button>
          ))}
        </div>
        <div className="sidebar-spacer" />
        <div className="sidebar-tip">
          <div className="tip-icon"><Icon name="spark" size={17} /></div>
          <p>Little by little,<br />a little becomes a lot.</p>
        </div>
        {/* <button className="nav-item settings-link" onClick={() => setNotice('Your study data stays on this device. Export a backup from My decks.')}>
          <Icon name="settings" size={19} /><span>Settings</span>
        </button> */}
        <div className="profile">
          <div className="avatar">あ</div><div><strong>Made with ❤️</strong><span>すごいね！</span></div>
        </div>
      </aside>

      <main className="main-content">
        <header className="topbar">
          <div className="breadcrumb"><span>My learning</span><Icon name="chevron" size={15} /><strong>{isStudying ? 'Study session' : activeNav}</strong></div>
          <div className="topbar-actions"><div className="streak-pill"><span>✦</span> {streakCount ? `${streakCount} day streak` : 'Start a streak'}</div><button className="icon-button theme-toggle" aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} theme`} aria-pressed={theme === 'dark'} title={`Switch to ${theme === 'light' ? 'dark' : 'light'} theme`} onClick={() => setTheme((current) => current === 'light' ? 'dark' : 'light')}><Icon name={theme === 'light' ? 'moon' : 'sun'} size={18} /></button><button className="icon-button notification-button" aria-label="Study reminder" onClick={() => setNotice('You’re all caught up on reminders. Keep your streak going!')}><span className="notification-dot" />♧</button></div>
        </header>

        <div className="page-content">
          {isStudying && currentCard ? (
            <section className="study-page">
              <button className="back-link" onClick={() => setIsStudying(false)}><Icon name="back" size={17} /> Back to overview</button>
              <div className="study-heading"><div><div className="eyebrow">STUDY SESSION · {selectedStudyDecks.length > 1 ? `MIXED REVIEW · ${selectedStudyDecks.length} DECKS` : currentDeck?.name.toUpperCase()}</div><h1>Time to remember<span className="accent-dot">.</span></h1><p>Take a breath, think of the answer, then flip when you’re ready.</p></div><button className="shuffle-button" onClick={() => { setStudyQueue((queue) => [...queue].sort(() => Math.random() - 0.5)); setCardIndex(0); setIsFlipped(false) }}><Icon name="shuffle" size={17} /> Shuffle</button></div>
              <div className="study-progress"><div className="progress-track"><span style={{ width: `${((cardIndex + 1) / studyQueue.length) * 100}%` }} /></div><span>{cardIndex + 1} <span className="muted">/ {studyQueue.length} · {Math.floor(remainingSeconds / 60)}:{String(remainingSeconds % 60).padStart(2, '0')} left</span></span></div>
              <div className="study-display-controls">
                <div className="furigana-controls" role="group" aria-label="Furigana display">
                  <span>Furigana</span>
                  {([
                    ['above', 'Above'],
                    ['below', 'Below'],
                    ['hidden', 'Hide'],
                  ] as const).map(([mode, label]) => (
                    <button key={mode} type="button" aria-pressed={furiganaMode === mode} className={furiganaMode === mode ? 'active' : ''} onClick={() => setFuriganaMode(mode)}>{label}</button>
                  ))}
                </div>
                <div className="furigana-controls" role="group" aria-label="Romaji display">
                  <span>Romaji</span>
                  <button type="button" aria-label="Hide romaji" aria-pressed={romajiHidden} className={romajiHidden ? 'active' : ''} onClick={() => setRomajiHidden((hidden) => !hidden)}>Hide</button>
                </div>
              </div>
              <button className={`flashcard ${isFlipped ? 'flipped' : ''}`} onClick={() => setIsFlipped((flipped) => !flipped)} aria-label={isFlipped ? 'Show prompt side' : 'Reveal the answer'}>
                {!isFlipped ? <div className="card-face">
                  <div className="card-topline"><span className="card-tag">ESPAÑOL → 日本語</span><span className="card-number">#{String(cardIndex + 1).padStart(2, '0')}</span></div>
                  <div className="prompt-label">How do you say this in Japanese?</div>
                  <div className="prompt-word">{currentCard.spanish || currentCard.english}</div>
                  {currentCard.english && currentCard.spanish && <div className="prompt-hint">{currentCard.english}</div>}
                  <div className="flip-hint"><span className="flip-key">↵</span> Think it through, then tap to reveal</div>
                  <div className="card-decoration">あ</div>
                </div> : <div className="card-face answer-face">
                  <div className="card-topline"><span className="card-tag answer-tag">YOUR ANSWER</span><span className="card-number">日本語</span></div>
                  <div className="answer-kana">{currentCard.kana}</div>
                  {currentCard.kanji && <div className="answer-kanji"><FuriganaText text={currentCard.kanji} mode={furiganaMode} /></div>}
                  {!romajiHidden && currentCard.reading && <div className="answer-reading">{currentCard.reading}</div>}
                  <div className="answer-divider" />
                  <div className="answer-meaning">{currentCard.english}{currentCard.spanish ? <span> · {currentCard.spanish}</span> : null}</div>
                  {currentCard.example && <div className="example-box"><p><FuriganaText text={currentCard.example} mode={furiganaMode} /></p><span>{currentCard.exampleTranslation}</span></div>}
                  <div className="flip-hint answer-hint">How well did you remember?</div>
                </div>}
              </button>
              {!isFlipped ? <button className="reveal-button" onClick={() => setIsFlipped(true)}>Show answer <span>↗</span></button> :
                <div className="rating-row" aria-label="Rate your recall">
                  <button className="rating again" onClick={() => rateCard('again')}><span>Again</span><small>Forgot · &lt;1m</small></button>
                  <button className="rating hard" onClick={() => rateCard('hard')}><span>Hard</span><small>Tricky · 1 day</small></button>
                  <button className="rating good" onClick={() => rateCard('good')}><span>Good</span><small>Got it · 3 days</small></button>
                  <button className="rating easy" onClick={() => rateCard('easy')}><span>Easy</span><small>Easy · 7 days</small></button>
                </div>}
              <div className="session-note"><Icon name="spark" size={16} /> Say it out loud before you move on. It really helps!</div>
            </section>
          ) : activeNav === 'My decks' ? (
            <section className="decks-page">
              <div className="page-heading-row"><div><div className="eyebrow">YOUR PERSONAL LIBRARY</div><h1>My decks<span className="accent-dot">.</span></h1><p>Build a collection that makes learning feel like yours.</p></div><button className="primary-button" onClick={openNewDeckForm}><Icon name="plus" size={18} /> Create a deck</button></div>
              {persistenceStatus !== 'checking' && <p className="storage-retention-note" role="status">{persistenceStatus === 'persistent' ? 'This browser has granted protection against automatic storage eviction. Export a JSON backup for safekeeping.' : persistenceStatus === 'best-effort' ? 'Your library is saved on this device, but the browser may clear it automatically. Export a JSON backup regularly.' : persistenceStatus === 'unsupported' ? 'Your library is saved on this device, but storage protection is unavailable in this browser. Export a JSON backup regularly.' : 'Could not confirm storage protection. Export a JSON backup regularly.'}</p>}
              <div className="deck-toolbar"><span>{data.decks.length} decks · {allCards.length} cards</span><div><button className="outline-button" onClick={() => { setExportSelectedIds(data.decks.map((deck) => deck.id)); setShowExportModal(true) }}><Icon name="download" size={16} /> Export JSON</button><button className="outline-button" onClick={() => importRef.current?.click()}><Icon name="upload" size={16} /> Import file</button><button className="outline-button" onClick={importProjectDecks}>Project starter</button><input ref={importRef} className="visually-hidden" type="file" accept="application/json,.json" onChange={importDecks} /></div></div>
              <div className="deck-grid">{visibleDecks.map((deck) => <DeckCard key={deck.id} deck={deck} onStudy={() => openStudy(deck)} onSelect={() => selectLibraryDeck(deck)} onEdit={() => openDeckEditor(deck)} onDelete={() => requestDeckDelete(deck)} selected={deck.id === selectedDeckId} />)}</div>
              <div className="deck-carousel" ref={deckCarouselRef} role="region" aria-label="Deck carousel" aria-roledescription="carousel" onScroll={handleDeckCarouselScroll}>
                {data.decks.map((deck, index) => <div className="deck-carousel-slide" data-deck-id={deck.id} key={deck.id} role="group" aria-roledescription="slide" aria-label={`${deck.name}, ${index + 1} of ${data.decks.length}`}><DeckCard deck={deck} onStudy={() => openStudy(deck)} onSelect={() => selectLibraryDeck(deck)} onEdit={() => openDeckEditor(deck)} onDelete={() => requestDeckDelete(deck)} selected={deck.id === selectedDeckId} /></div>)}
              </div>
              <div className="deck-carousel-controls">
                <button className="carousel-arrow" aria-label="Previous deck" disabled={selectedDeckIndex <= 0} onClick={() => { const deck = data.decks[selectedDeckIndex - 1]; if (deck) selectLibraryDeck(deck) }}><Icon name="back" size={16} /></button>
                <span>{selectedDeckIndex + 1} of {data.decks.length}{selectedDeck ? ` · ${selectedDeck.name}` : ''}</span>
                <button className="carousel-arrow" aria-label="Next deck" disabled={selectedDeckIndex < 0 || selectedDeckIndex >= data.decks.length - 1} onClick={() => { const deck = data.decks[selectedDeckIndex + 1]; if (deck) selectLibraryDeck(deck) }}><Icon name="chevron" size={16} /></button>
              </div>
              <Pagination label="Deck" page={currentDeckPage} pageCount={deckPageCount} onChange={setDeckPage} className="deck-pagination" />
              {selectedDeck && <div className="selected-deck-panel">
                <div className="panel-title-row"><div><div className="eyebrow">SELECTED DECK</div><h2>{selectedDeck.name}</h2><p>{selectedDeck.description}</p></div><button className="outline-button" onClick={openNewCardForm}><Icon name="plus" size={16} /> Add a card</button></div>
                <CardList deck={selectedDeck} page={currentCardPage} onEdit={openCardEditor} onDelete={setCardPendingDelete} />
                <Pagination label="Card" page={currentCardPage} pageCount={cardPageCount} onChange={setCardPage} className="card-pagination" />
              </div>}
            </section>
          ) : activeNav === 'Kanji' ? (
            <KanjiModule active={activeNav === 'Kanji'} />
          ) : activeNav === 'Progress' ? (
            <section className="progress-page">
              <div className="eyebrow">YOUR LEARNING JOURNEY</div><h1>Look how far you’ve come<span className="accent-dot">.</span></h1><p className="page-intro">Every card you remember is a little win worth celebrating.</p>
              <div className="metric-grid"><Metric label="Cards in your library" value={allCards.length} detail="across all your decks" icon="cards" /><Metric label="Reviewed today" value={reviewedCount} detail="cards practiced today" icon="sun" /><Metric label="Cards due" value={dueCount} detail="ready when you are" icon="spark" /></div>
              <div className="progress-feature"><div className="progress-ring" style={{ '--ring': `${averageMastery}%` } as React.CSSProperties}><span>{averageMastery}<small>%</small></span></div><div><div className="eyebrow">YOUR MOMENTUM</div><h2>Steady progress, one day at a time.</h2><p>Cards you review regularly become easier to remember. Keep your sessions short and consistent.</p></div></div>
            </section>
          ) : activeNav === 'Flashcards' ? (
            <section className="decks-page">
              <div className="page-heading-row"><div><div className="eyebrow">ACTIVE RECALL · MIXED PRACTICE</div><h1>Plan your session<span className="accent-dot">.</span></h1><p>Choose your decks, session length, and how many cards to review.</p></div><button className="primary-button" disabled={eligibleStudyCount === 0} onClick={() => startStudyWithDecks(selectedStudyDeckIds, sessionCardCount, studyDurationMinutes)}><Icon name="cards" size={17} /> Start session · {sessionCardCount} cards</button></div>
              <button className="text-link select-all-decks" onClick={() => setSelectedStudyDeckIds(selectedStudyDeckIds.length === data.decks.length ? [] : data.decks.map((deck) => deck.id))}>{selectedStudyDeckIds.length === data.decks.length ? 'Clear selection' : 'Select all decks'}</button>
              <div className="study-setup">
                <div className="setup-control">
                  <label htmlFor="study-duration">Session time</label>
                  <select id="study-duration" value={studyDurationMinutes} onChange={(event) => setStudyDurationMinutes(Number(event.target.value))}>
                    {[5, 10, 15, 20, 30].map((minutes) => <option key={minutes} value={minutes}>{minutes} minutes</option>)}
                  </select>
                </div>
                <div className="setup-control card-quantity-control">
                  <label htmlFor="study-card-count">Cards in this session <strong>{sessionCardCount}</strong></label>
                  <input id="study-card-count" type="range" min="1" max={Math.max(eligibleStudyCount, 1)} value={sessionCardCount || 1} disabled={eligibleStudyCount === 0} onChange={(event) => setStudyCardLimit(Number(event.target.value))} />
                  <div className="setup-range-labels"><span>1</span><span>{eligibleStudyCount} available</span></div>
                </div>
                <div className="setup-estimate"><Icon name="spark" size={17} /><span><strong>About {sessionCardCount} min</strong><small>Estimated at 1 minute per card. The session stops at your time limit.</small></span></div>
                <label className="include-not-due-option">
                  <input type="checkbox" checked={includeNotDueCards} onChange={(event) => setIncludeNotDueCards(event.target.checked)} />
                  <span><strong>Include cards that aren’t due yet</strong><small>Due cards will still come first.</small></span>
                </label>
              </div>
              <div className="study-deck-list">{data.decks.map((deck) => <label key={deck.id} className={`study-deck-option ${selectedStudyDeckIds.includes(deck.id) ? 'checked' : ''}`}><input type="checkbox" checked={selectedStudyDeckIds.includes(deck.id)} onChange={() => toggleStudyDeck(deck.id)} /><span className={`deck-row-art ${deck.color}`}>{deck.color === 'coral' ? 'あ' : deck.color === 'lavender' ? 'い' : 'う'}</span><span className="study-deck-info"><strong>{deck.name}</strong><small>{deck.description}</small></span><span className="study-deck-count">{deck.cards.length} cards · {deck.cards.filter((card) => card.dueAt <= now).length} due</span></label>)}</div>
            </section>
          ) : (
            <>
              <section className="welcome-row">
                <div><div className="eyebrow"><span className="eyebrow-spark"></span> {todayLabel.toUpperCase()}</div><h1>おかえりなさい<span className="accent-dot">.</span></h1><p className="welcome-subtitle">A little practice today goes a long way.</p></div>
                <div className="streak-card"><div className="streak-flower">✿</div><div><strong>{streakCount} {streakCount === 1 ? 'day' : 'days'}</strong><span>{streakCount ? 'your learning streak' : 'your first streak starts today'}</span></div><div className="streak-days">{weekDays.map((day) => <span key={day.key} className={studyDateSet.has(day.key) ? 'done' : ''}>{day.label}</span>)}</div></div>
              </section>
              <section className="daily-card">
                <div className="daily-copy"><div className="eyebrow light-eyebrow"><Icon name="sun" size={14} /> YOUR DAILY PRACTICE</div><h2>Small steps.<br />Big <span>「進歩」</span>.</h2><p>You’ve got this. Your next favorite word is just a card away.</p><button className="daily-button" onClick={() => openStudy()}>Start studying <span>→</span></button><div className="daily-meta"><span><Icon name="cards" size={16} /> {Math.min(dueCount, selectedDeck?.cards.length ?? 0)} cards to review</span><i /><span>~5 min</span></div></div>
                <div className="daily-art" aria-hidden="true"><div className="sun-disc" /><span className="art-kanji">学</span><span className="art-kana">まなぶ</span><div className="art-orbit orbit-one" /><div className="art-orbit orbit-two" /><span className="art-flower flower-one">✿</span><span className="art-flower flower-two">✳</span><span className="art-dot dot-one" /><span className="art-dot dot-two" /></div>
              </section>
              <section className="stats-row"><Metric label="Cards in library" value={allCards.length} detail="across your decks" icon="cards" /><Metric label="Ready to review" value={dueCount} detail="a little practice today" icon="sun" /><Metric label="Your progress" value={`${averageMastery}%`} detail="keep the rhythm going" icon="chart" progress={averageMastery} /></section>
              <section className="bottom-grid">
                <div className="deck-section"><div className="section-heading"><div><div className="eyebrow">YOUR COLLECTION</div><h2>Pick a deck</h2></div><button className="text-link" onClick={() => selectNav('My decks')}>View all <Icon name="arrow" size={15} /></button></div>
                  <div className="deck-list">{data.decks.slice(0, 3).map((deck) => <DeckRow key={deck.id} deck={deck} onClick={() => { setSelectedDeckId(deck.id); openStudy(deck) }} />)}</div>
                  <button className="add-deck-button" onClick={openNewDeckForm}><span><Icon name="plus" size={17} /></span> Create a new deck</button>
                </div>
                <aside className="practice-aside"><div className="section-heading"><div><div className="eyebrow">A GENTLE REMINDER</div><h2>Learning tip</h2></div><div className="tip-sun"><Icon name="spark" size={18} /></div></div><div className="practice-tip"><div className="tip-quote">“</div><p>Try saying each new word out loud before you flip the card.</p><span>It helps your memory <i>and</i> your pronunciation.</span><div className="tip-doodle">あ<span>・</span>ア</div></div>                <div className="week-progress"><div className="week-progress-head"><span>This week</span><span>{reviewedCount} cards reviewed today</span></div><div className="week-bars">{weekDays.map((day) => { const studied = studyDateSet.has(day.key); return <div key={day.key} className="week-day"><div className={`week-bar ${studied ? 'filled' : ''}`} style={{ height: studied ? '40px' : '12px' }} /><span>{day.label}</span></div> })}</div></div></aside>
              </section>
            </>
          )}
        </div>
      </main>
      <nav className="mobile-nav" aria-label="Mobile navigation">{[['Overview','home'],['Flashcards','cards'],['My decks','layers'],['Kanji','kanji'],['Progress','chart']].map(([label, icon]) => <button key={label} className={activeNav === label ? 'active' : ''} onClick={() => selectNav(label)}><Icon name={icon} size={20} /><span>{label === 'Overview' ? 'Home' : label === 'My decks' ? 'Decks' : label}</span></button>)}</nav>

      {showDeckForm && <Modal title={deckBeingEdited ? 'Edit deck' : 'Create a deck'} subtitle={deckBeingEdited ? 'Update this deck’s name, description, or color. Its cards and review progress will stay the same.' : 'A little collection of words that matter to you.'} onClose={() => { setShowDeckForm(false); setDeckBeingEdited(null) }}><form key={deckBeingEdited?.id ?? 'new-deck'} className="modal-form" onSubmit={saveDeck}><label>Deck name<input name="name" required maxLength={40} placeholder="e.g. At the coffee shop" defaultValue={deckBeingEdited?.name ?? ''} autoFocus /></label><label>A short description<input name="description" maxLength={90} placeholder="What are you learning?" defaultValue={deckBeingEdited?.description ?? ''} /></label><fieldset className="deck-color-picker"><legend>Deck color</legend><div className="deck-color-options">{deckColors.map(({ value, label }) => <label key={value}><input type="radio" name="color" value={value} defaultChecked={value === (deckBeingEdited?.color ?? 'purple')} /><span className={`deck-color-swatch ${value}`} aria-hidden="true" /><span>{label}</span></label>)}</div></fieldset><div className="modal-actions"><button type="button" className="outline-button" onClick={() => { setShowDeckForm(false); setDeckBeingEdited(null) }}>Cancel</button><button type="submit" className="primary-button"><Icon name={deckBeingEdited ? 'check' : 'plus'} size={17} /> {deckBeingEdited ? 'Save changes' : 'Create deck'}</button></div></form></Modal>}
      {deckPendingDelete && <Modal title="Delete this deck?" subtitle="This cannot be undone. Review what will be removed and confirm below." onClose={cancelDeckDelete}>
        <div className="delete-card-preview"><strong>{deckPendingDelete.name}</strong><span>{deckPendingDelete.cards.length} {deckPendingDelete.cards.length === 1 ? 'card' : 'cards'} and their review schedules will be deleted.</span></div>
        <div className="replace-warning"><strong>This will permanently delete this deck.</strong><span>The deck and all its cards and review progress will be removed from this device.</span><label><input type="checkbox" checked={confirmDeckDelete} onChange={(event) => setConfirmDeckDelete(event.target.checked)} />I understand and want to delete this deck.</label></div>
        <div className="modal-actions"><button className="outline-button" onClick={cancelDeckDelete}>Keep deck</button><button className="primary-button danger-button" disabled={!confirmDeckDelete} onClick={deleteDeck}><Icon name="trash" size={16} /> Delete deck</button></div>
      </Modal>}
      {showCardForm && selectedDeck && <Modal title={cardBeingEdited ? 'Edit flashcard' : 'Add a flashcard'} subtitle={`${cardBeingEdited ? 'Update' : 'Add'} a word in ${selectedDeck.name}. Use 漢字[かな] to add furigana, e.g. 食[た]べる.`} onClose={() => { setShowCardForm(false); setCardBeingEdited(null) }}>
        <form key={cardBeingEdited?.id ?? 'new-card'} className="modal-form card-form" onSubmit={saveCard}>
          <div className="form-pair"><label>English meaning<input name="english" required placeholder="e.g. To drink" defaultValue={cardBeingEdited?.english ?? ''} /></label><label>Spanish meaning<input name="spanish" placeholder="e.g. Beber" defaultValue={cardBeingEdited?.spanish ?? ''} /></label></div>
          <div className="form-pair"><label>Hiragana / Katakana<input name="kana" required placeholder="のむ" defaultValue={cardBeingEdited?.kana ?? ''} /></label><label>Kanji <span className="optional">(optional)</span><input name="kanji" placeholder="飲[の]む" defaultValue={cardBeingEdited?.kanji ?? ''} /></label></div>
          <div className="form-pair"><label>Reading <span className="optional">(optional)</span><input name="reading" placeholder="nomu" defaultValue={cardBeingEdited?.reading ?? ''} /></label><label>Example <span className="optional">(Japanese)</span><input name="example" placeholder="水[みず]を飲[の]みます。" defaultValue={cardBeingEdited?.example ?? ''} /></label></div>
          <label>Example translation <span className="optional">(optional)</span><input name="exampleTranslation" placeholder="Bebo agua." defaultValue={cardBeingEdited?.exampleTranslation ?? ''} /></label>
          <div className="modal-actions"><button type="button" className="outline-button" onClick={() => { setShowCardForm(false); setCardBeingEdited(null) }}>Cancel</button><button type="submit" className="primary-button"><Icon name={cardBeingEdited ? 'check' : 'plus'} size={17} /> {cardBeingEdited ? 'Save changes' : 'Add card'}</button></div>
        </form>
      </Modal>}
      {cardPendingDelete && selectedDeck && <Modal title="Delete flashcard?" subtitle="This removes the card and its review schedule from this deck. This cannot be undone." onClose={() => setCardPendingDelete(null)}>
        <div className="delete-card-preview"><strong><FuriganaText text={cardPendingDelete.kanji || cardPendingDelete.kana} /></strong><span>{cardPendingDelete.english}{cardPendingDelete.spanish ? ` · ${cardPendingDelete.spanish}` : ''}</span></div>
        <div className="modal-actions"><button className="outline-button" onClick={() => setCardPendingDelete(null)}>Keep card</button><button className="primary-button danger-button" onClick={deleteCard}><Icon name="trash" size={16} /> Delete card</button></div>
      </Modal>}
      {showExportModal && <Modal title="Export your decks" subtitle="Choose which decks to back up or move to another device." onClose={() => setShowExportModal(false)}>
        <div className="deck-selection-toolbar"><label className="select-all-option"><input type="checkbox" checked={data.decks.length > 0 && exportSelectedIds.length === data.decks.length} onChange={() => setExportSelectedIds(exportSelectedIds.length === data.decks.length ? [] : data.decks.map((deck) => deck.id))} />Select all decks</label><span>{exportSelectedIds.length} selected</span></div>
        <div className="deck-choice-list">{data.decks.map((deck) => <DeckChoice key={deck.id} deck={deck} checked={exportSelectedIds.includes(deck.id)} onChange={() => setExportSelectedIds((ids) => ids.includes(deck.id) ? ids.filter((id) => id !== deck.id) : [...ids, deck.id])} />)}</div>
        <div className="modal-actions"><button className="outline-button" onClick={() => setShowExportModal(false)}>Cancel</button><button className="primary-button" disabled={exportSelectedIds.length === 0} onClick={exportDecks}><Icon name="download" size={16} /> Export selected</button></div>
      </Modal>}
      {showImportModal && <Modal title="Import decks" subtitle={`${importPreview.length} ${importPreview.length === 1 ? 'deck' : 'decks'} found. Choose which ones to add.`} onClose={() => setShowImportModal(false)}>
        <div className="deck-selection-toolbar"><label className="select-all-option"><input type="checkbox" checked={importPreview.length > 0 && importSelectedIds.length === importPreview.length} onChange={() => setImportSelectedIds(importSelectedIds.length === importPreview.length ? [] : importPreview.map((deck) => deck.id))} />Select all decks</label><span>{importSelectedIds.length} selected</span></div>
        <div className="deck-choice-list">{importPreview.map((deck, index) => <DeckChoice key={`${deck.id}-${index}`} deck={deck} checked={importSelectedIds.includes(deck.id)} onChange={() => setImportSelectedIds((ids) => ids.includes(deck.id) ? ids.filter((id) => id !== deck.id) : [...ids, deck.id])} />)}</div>
        <fieldset className="import-mode-options"><legend>How should these decks be added?</legend><label><input type="radio" name="import-mode" checked={importMode === 'merge'} onChange={() => { setImportMode('merge'); setConfirmReplace(false) }} /><span><strong>Add to my library</strong><small>Keep your decks and add the selected ones.</small></span></label><label><input type="radio" name="import-mode" checked={importMode === 'replace'} onChange={() => { setImportMode('replace'); setConfirmReplace(false) }} /><span><strong>Replace my entire library</strong><small>Use this when restoring a full backup on another device.</small></span></label></fieldset>
        {importMode === 'replace' && <div className="replace-warning"><strong>This will delete everything currently in this library.</strong><span>All local decks and study history will be replaced by only the decks selected above. This cannot be undone. Export a backup first if you may need your current data.</span><label><input type="checkbox" checked={confirmReplace} onChange={(event) => setConfirmReplace(event.target.checked)} />I understand and want to replace this library.</label></div>}
        <div className="modal-actions"><button className="outline-button" onClick={() => setShowImportModal(false)}>Cancel</button><button className={`primary-button ${importMode === 'replace' ? 'danger-button' : ''}`} disabled={importSelectedIds.length === 0 || (importMode === 'replace' && !confirmReplace)} onClick={applyImport}>{importMode === 'replace' ? 'Replace entire library' : 'Import selected'}</button></div>
      </Modal>}
      {notice && <div className="toast" role="status"><span className="toast-check"><Icon name="check" size={16} /></span>{notice}<button onClick={() => setNotice('')} aria-label="Dismiss message"><Icon name="close" size={16} /></button></div>}
    </div>
  )
}

function Metric({ label, value, detail, icon, progress }: { label: string; value: string | number; detail: string; icon: string; progress?: number }) {
  return <div className="metric-card"><div className="metric-top"><span>{label}</span><span className="metric-icon"><Icon name={icon} size={18} /></span></div><strong>{value}</strong><div className="metric-detail">{progress !== undefined ? <span className="mini-progress"><i style={{ width: `${progress}%` }} /></span> : null}{detail}</div></div>
}

function DeckCard({ deck, onStudy, onSelect, onEdit, onDelete, selected }: { deck: Deck; onStudy: () => void; onSelect: () => void; onEdit: () => void; onDelete: () => void; selected: boolean }) {
  return <article className={`deck-card ${selected ? 'selected' : ''}`}><button className={`deck-card-art ${deck.color}`} onClick={onSelect} aria-label={`Select ${deck.name}`} aria-pressed={selected}><span className="deck-card-jp">{deck.color === 'coral' ? 'ことば' : deck.color === 'lavender' ? 'あいう' : '会話'}</span><span className="deck-card-mark">✳</span></button><div className="deck-card-content"><div className="deck-card-title"><h3>{deck.name}</h3><span>{deck.cards.length} cards</span></div><p>{deck.description}</p><div className="deck-card-actions"><button className="deck-card-study" onClick={onStudy}>Study deck <Icon name="arrow" size={15} /></button><span className="card-list-actions"><button type="button" aria-label={`Edit deck ${deck.name}`} title="Edit deck" onClick={onEdit}><Icon name="edit" size={14} /></button><button type="button" aria-label={`Delete deck ${deck.name}`} title="Delete deck" onClick={onDelete}><Icon name="trash" size={14} /></button></span></div></div></article>
}

function DeckChoice({ deck, checked, onChange }: { deck: Deck; checked: boolean; onChange: () => void }) {
  return <label className="deck-choice-row"><input type="checkbox" checked={checked} onChange={onChange} /><span className={`deck-dot ${deck.color}`} /><span className="deck-choice-info"><strong>{deck.name}</strong><small>{deck.cards.length} cards</small></span></label>
}

function DeckRow({ deck, onClick }: { deck: Deck; onClick: () => void }) {
  const percentage = deck.cards.length ? Math.min(100, Math.round(deck.cards.reduce((sum, card) => sum + card.repetitions, 0) / deck.cards.length * 20)) : 0
  return <button className="deck-row" onClick={onClick}><span className={`deck-row-art ${deck.color}`}>{deck.color === 'coral' ? 'あ' : deck.color === 'lavender' ? 'い' : 'う'}</span><span className="deck-row-info"><strong>{deck.name}</strong><small>{deck.cards.length} cards · {percentage}% familiar</small></span><span className="deck-row-progress"><i style={{ width: `${percentage}%` }} /></span><span className="deck-row-arrow"><Icon name="chevron" size={18} /></span></button>
}

function CardList({ deck, page, onEdit, onDelete }: { deck: Deck; page: number; onEdit: (card: Flashcard) => void; onDelete: (card: Flashcard) => void }) {
  const cards = deck.cards.slice(page * CARDS_PER_PAGE, (page + 1) * CARDS_PER_PAGE)
  if (deck.cards.length === 0) return <div className="card-list-more">No cards yet — add your first one above.</div>
  return <div className="card-list">{cards.map((card) => <div className="card-list-row" key={card.id}>
    <span className="card-list-kana">{card.kana}</span>
    <span className="card-list-meaning">{card.english}<small>{card.spanish}</small></span>
    <span className="card-list-kanji"><FuriganaText text={card.kanji || card.reading} /></span>
    <span className="card-list-actions">
      <button type="button" aria-label={`Edit ${card.english}`} title="Edit card" onClick={() => onEdit(card)}><Icon name="edit" size={14} /></button>
      <button type="button" aria-label={`Delete ${card.english}`} title="Delete card" onClick={() => onDelete(card)}><Icon name="trash" size={14} /></button>
    </span>
  </div>)}</div>
}

function Pagination({ label, page, pageCount, onChange, className = '' }: { label: string; page: number; pageCount: number; onChange: (page: number) => void; className?: string }) {
  if (pageCount <= 1) return null
  return <nav className={`pagination ${className}`} aria-label={`${label} pages`}>
    <button type="button" aria-label={`Previous ${label.toLowerCase()} page`} disabled={page === 0} onClick={() => onChange(page - 1)}><Icon name="back" size={15} /></button>
    <span>{label} page {page + 1} of {pageCount}</span>
    <button type="button" aria-label={`Next ${label.toLowerCase()} page`} disabled={page >= pageCount - 1} onClick={() => onChange(page + 1)}><Icon name="chevron" size={15} /></button>
  </nav>
}

function Modal({ title, subtitle, onClose, children }: { title: string; subtitle: string; onClose: () => void; children: React.ReactNode }) {
  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}><section className="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title"><button className="modal-close" onClick={onClose} aria-label="Close"><Icon name="close" size={19} /></button><div className="eyebrow">MAKE IT YOURS</div><h2 id="modal-title">{title}</h2><p>{subtitle}</p>{children}</section></div>
}

export default App
