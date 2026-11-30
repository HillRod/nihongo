import { useEffect, useMemo, useRef, useState } from 'react'
import { loadStoredData, saveStoredData } from './storage'
import type { AppData, Deck, Flashcard, StudyCardRef } from './types'
import './App.css'

const today = () => new Date().toISOString().slice(0, 10)
const createId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`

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
        makeCard('To eat', 'Comer', 'たべる', '食べる', 'taberu', 'すしを食べます。', 'Como sushi.'),
        makeCard('Water', 'Agua', 'みず', '水', 'mizu', '水をください。', 'Agua, por favor.'),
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
  settings: <><circle cx="12" cy="12" r="3" /><path d="m19.4 15 .1.1 1.4 1.1-1.4 2.4-1.7-.7a8 8 0 0 1-1.7 1l-.3 1.8h-2.8l-.3-1.8a8 8 0 0 1-1.7-1l-1.7.7-1.4-2.4L7.3 15a8 8 0 0 1 0-2l-1.4-1.1 1.4-2.4 1.7.7a8 8 0 0 1 1.7-1l.3-1.8h2.8l.3 1.8a8 8 0 0 1 1.7 1l1.7-.7 1.4 2.4-1.4 1.1a8 8 0 0 1-.1 2Z" /></>,
  plus: <><path d="M12 5v14M5 12h14" /></>,
  arrow: <><path d="M7 17 17 7M7 7h10v10" /></>,
  chevron: <path d="m9 18 6-6-6-6" />,
  back: <><path d="m15 18-6-6 6-6" /><path d="M9 12h11" /></>,
  shuffle: <><path d="m18 14 4 4-4 4M18 2l4 4-4 4M2 18h2.5a5 5 0 0 0 4-2l7-10a5 5 0 0 1 4-2H22M2 6h2.5a5 5 0 0 1 4 2l1 1M14 15l1.5 2a5 5 0 0 0 4 2H22" /></>,
  close: <><path d="m18 6-12 12M6 6l12 12" /></>,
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
  const [theme, setTheme] = useState<'light' | 'dark'>(() => localStorage.getItem('nihongo-theme') === 'dark' ? 'dark' : 'light')
  const [now, setNow] = useState(() => Date.now())
  const [activeNav, setActiveNav] = useState('Overview')
  const [selectedDeckId, setSelectedDeckId] = useState(data.decks[0]?.id ?? '')
  const [selectedStudyDeckIds, setSelectedStudyDeckIds] = useState<string[]>(initialData.decks[0] ? [initialData.decks[0].id] : [])
  const [isStudying, setIsStudying] = useState(false)
  const [isFlipped, setIsFlipped] = useState(false)
  const [cardIndex, setCardIndex] = useState(0)
  const [studyQueue, setStudyQueue] = useState<StudyCardRef[]>([])
  const [showDeckForm, setShowDeckForm] = useState(false)
  const [showCardForm, setShowCardForm] = useState(false)
  const [showExportModal, setShowExportModal] = useState(false)
  const [showImportModal, setShowImportModal] = useState(false)
  const [exportSelectedIds, setExportSelectedIds] = useState<string[]>([])
  const [importPreview, setImportPreview] = useState<Deck[]>([])
  const [importSelectedIds, setImportSelectedIds] = useState<string[]>([])
  const [importMode, setImportMode] = useState<'merge' | 'replace'>('merge')
  const [confirmReplace, setConfirmReplace] = useState(false)
  const [notice, setNotice] = useState('')
  const importRef = useRef<HTMLInputElement>(null)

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
    localStorage.setItem('nihongo-theme', theme)
  }, [theme])

  const selectedDeck = data.decks.find((deck) => deck.id === selectedDeckId) ?? data.decks[0]
  const selectedStudyDecks = data.decks.filter((deck) => selectedStudyDeckIds.includes(deck.id))
  const allCards = data.decks.flatMap((deck) => deck.cards.map((card) => ({ ...card, deckId: deck.id })))
  const dueCount = allCards.filter((card) => card.dueAt <= now).length
  const selectedDueCount = selectedStudyDecks.flatMap((deck) => deck.cards).filter((card) => card.dueAt <= now).length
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

  const openStudy = (deck?: Deck) => {
    const target = deck ?? selectedDeck
    if (!target) {
      setNotice('Create or import a deck before starting a study session.')
      return
    }
    setSelectedDeckId(target.id)
    startStudyWithDecks([target.id])
  }

  const startStudyWithDecks = (deckIds: string[]) => {
    const decks = data.decks.filter((deck) => deckIds.includes(deck.id))
    const cards = decks.flatMap((deck) => deck.cards.map((card) => ({ deckId: deck.id, cardId: card.id, dueAt: card.dueAt })))
    if (cards.length === 0) {
      setNotice('Choose at least one deck that contains cards to study.')
      return
    }
    const dueCards = cards.filter((card) => card.dueAt <= Date.now())
    const queue = (dueCards.length ? dueCards : cards).map(({ deckId, cardId }) => ({ deckId, cardId })).sort(() => Math.random() - 0.5)
    setSelectedStudyDeckIds(decks.map((deck) => deck.id))
    if (decks.length === 1) setSelectedDeckId(decks[0].id)
    setStudyQueue(queue)
    setCardIndex(0)
    setIsFlipped(false)
    setIsStudying(true)
    setActiveNav('Flashcards')
  }

  const rateCard = (rating: 'again' | 'hard' | 'good' | 'easy') => {
    if (!currentDeck || !currentCard) return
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
    setIsFlipped(false)
    if (cardIndex + 1 >= studyQueue.length) {
      setIsStudying(false)
      setNotice('Session complete. Great work showing up for your Japanese today!')
    } else {
      setCardIndex((index) => index + 1)
    }
  }

  const createDeck = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const name = String(form.get('name') ?? '').trim()
    if (!name) return
    const deck: Deck = {
      id: createId(),
      name,
      description: String(form.get('description') ?? '').trim() || 'A little more Japanese, one card at a time',
      color: ['coral', 'lavender', 'mint'][data.decks.length % 3],
      cards: [],
    }
    setData((current) => ({ ...current, decks: [...current.decks, deck] }))
    setSelectedDeckId(deck.id)
    setShowDeckForm(false)
    setActiveNav('My decks')
  }

  const createCard = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!selectedDeck) return
    const form = new FormData(event.currentTarget)
    const card = makeCard(
      String(form.get('english') ?? '').trim(),
      String(form.get('spanish') ?? '').trim(),
      String(form.get('kana') ?? '').trim(),
      String(form.get('kanji') ?? '').trim(),
      String(form.get('reading') ?? '').trim(),
      String(form.get('example') ?? '').trim(),
      String(form.get('exampleTranslation') ?? '').trim(),
    )
    if (!card.english || !card.kana) return
    setData((current) => ({ ...current, decks: current.decks.map((deck) => deck.id === selectedDeck.id ? { ...deck, cards: [...deck.cards, card] } : deck) }))
    setShowCardForm(false)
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
      const response = await fetch('/decks/beginner-starter.json')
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
            ['Overview', 'home'], ['Flashcards', 'cards'], ['My decks', 'layers'], ['Progress', 'chart'],
          ].map(([label, icon]) => (
            <button key={label} aria-label={label} title={label} className={`nav-item ${activeNav === label ? 'active' : ''}`} onClick={() => selectNav(label)}>
              <Icon name={icon} size={19} /><span>{label}</span>
              {label === 'Flashcards' && <span className="nav-count">{dueCount}</span>}
            </button>
          ))}
        </nav>
        <div className="sidebar-decks-heading"><span className="sidebar-label">YOUR DECKS</span><button aria-label="Create a deck" className="tiny-add" onClick={() => setShowDeckForm(true)}><Icon name="plus" size={16} /></button></div>
        <div className="sidebar-decks">
          {data.decks.slice(0, 4).map((deck) => (
            <button key={deck.id} className={`deck-link ${selectedDeckId === deck.id ? 'chosen' : ''}`} onClick={() => { setSelectedDeckId(deck.id); selectNav('My decks') }}>
              <span className={`deck-dot ${deck.color}`} />{deck.name}<span className="deck-link-count">{deck.cards.length}</span>
            </button>
          ))}
        </div>
        <div className="sidebar-spacer" />
        <div className="sidebar-tip">
          <div className="tip-icon"><Icon name="spark" size={17} /></div>
          <p>Little by little,<br />a little becomes a lot.</p>
          <span>— Japanese proverb</span>
        </div>
        <button className="nav-item settings-link" onClick={() => setNotice('Your study data stays on this device. Export a backup from My decks.')}>
          <Icon name="settings" size={19} /><span>Settings</span>
        </button>
        <div className="profile">
          <div className="avatar">あ</div><div><strong>Japanese learner</strong><span>すごいね！</span></div>
          <span className="profile-menu">···</span>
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
              <div className="study-progress"><div className="progress-track"><span style={{ width: `${((cardIndex + 1) / studyQueue.length) * 100}%` }} /></div><span>{cardIndex + 1} <span className="muted">/ {studyQueue.length}</span></span></div>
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
                  {currentCard.kanji && <div className="answer-kanji">{currentCard.kanji}</div>}
                  {currentCard.reading && <div className="answer-reading">{currentCard.reading}</div>}
                  <div className="answer-divider" />
                  <div className="answer-meaning">{currentCard.english}{currentCard.spanish ? <span> · {currentCard.spanish}</span> : null}</div>
                  {currentCard.example && <div className="example-box"><p>{currentCard.example}</p><span>{currentCard.exampleTranslation}</span></div>}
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
              <div className="page-heading-row"><div><div className="eyebrow">YOUR PERSONAL LIBRARY</div><h1>My decks<span className="accent-dot">.</span></h1><p>Build a collection that makes learning feel like yours.</p></div><button className="primary-button" onClick={() => setShowDeckForm(true)}><Icon name="plus" size={18} /> Create a deck</button></div>
              <div className="deck-toolbar"><span>{data.decks.length} decks · {allCards.length} cards</span><div><button className="outline-button" onClick={() => { setExportSelectedIds(data.decks.map((deck) => deck.id)); setShowExportModal(true) }}><Icon name="download" size={16} /> Export JSON</button><button className="outline-button" onClick={() => importRef.current?.click()}><Icon name="upload" size={16} /> Import file</button><button className="outline-button" onClick={importProjectDecks}>Project starter</button><input ref={importRef} className="visually-hidden" type="file" accept="application/json,.json" onChange={importDecks} /></div></div>
              <div className="deck-grid">{data.decks.map((deck) => <DeckCard key={deck.id} deck={deck} onStudy={() => openStudy(deck)} onSelect={() => setSelectedDeckId(deck.id)} selected={deck.id === selectedDeckId} />)}</div>
              {selectedDeck && <div className="selected-deck-panel"><div className="panel-title-row"><div><div className="eyebrow">SELECTED DECK</div><h2>{selectedDeck.name}</h2><p>{selectedDeck.description}</p></div><button className="outline-button" onClick={() => setShowCardForm(true)}><Icon name="plus" size={16} /> Add a card</button></div><CardList deck={selectedDeck} /></div>}
            </section>
          ) : activeNav === 'Progress' ? (
            <section className="progress-page">
              <div className="eyebrow">YOUR LEARNING JOURNEY</div><h1>Look how far you’ve come<span className="accent-dot">.</span></h1><p className="page-intro">Every card you remember is a little win worth celebrating.</p>
              <div className="metric-grid"><Metric label="Cards in your library" value={allCards.length} detail="across all your decks" icon="cards" /><Metric label="Reviewed today" value={reviewedCount} detail="cards practiced today" icon="sun" /><Metric label="Cards due" value={dueCount} detail="ready when you are" icon="spark" /></div>
              <div className="progress-feature"><div className="progress-ring" style={{ '--ring': `${averageMastery}%` } as React.CSSProperties}><span>{averageMastery}<small>%</small></span></div><div><div className="eyebrow">YOUR MOMENTUM</div><h2>Steady progress, one day at a time.</h2><p>Cards you review regularly become easier to remember. Keep your sessions short and consistent.</p></div></div>
            </section>
          ) : activeNav === 'Flashcards' ? (
            <section className="decks-page">
              <div className="page-heading-row"><div><div className="eyebrow">ACTIVE RECALL · MIXED PRACTICE</div><h1>Choose your decks<span className="accent-dot">.</span></h1><p>Select one or mix topics to practice switching between them.</p></div><button className="primary-button" disabled={!selectedStudyDecks.some((deck) => deck.cards.length > 0)} onClick={() => startStudyWithDecks(selectedStudyDeckIds)}><Icon name="cards" size={17} /> Study selected · {selectedDueCount} due</button></div>
              <div className="study-deck-list">{data.decks.map((deck) => <label key={deck.id} className={`study-deck-option ${selectedStudyDeckIds.includes(deck.id) ? 'checked' : ''}`}><input type="checkbox" checked={selectedStudyDeckIds.includes(deck.id)} onChange={() => toggleStudyDeck(deck.id)} /><span className={`deck-row-art ${deck.color}`}>{deck.color === 'coral' ? 'あ' : deck.color === 'lavender' ? 'い' : 'う'}</span><span className="study-deck-info"><strong>{deck.name}</strong><small>{deck.description}</small></span><span className="study-deck-count">{deck.cards.length} cards · {deck.cards.filter((card) => card.dueAt <= now).length} due</span></label>)}</div>
              <button className="text-link select-all-decks" onClick={() => setSelectedStudyDeckIds(selectedStudyDeckIds.length === data.decks.length ? [] : data.decks.map((deck) => deck.id))}>{selectedStudyDeckIds.length === data.decks.length ? 'Clear selection' : 'Select all decks'}</button>
            </section>
          ) : (
            <>
              <section className="welcome-row">
                <div><div className="eyebrow"><span className="eyebrow-spark">✳</span> {todayLabel.toUpperCase()}</div><h1>おかえりなさい<span className="accent-dot">.</span></h1><p className="welcome-subtitle">A little practice today goes a long way.</p></div>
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
                  <button className="add-deck-button" onClick={() => setShowDeckForm(true)}><span><Icon name="plus" size={17} /></span> Create a new deck</button>
                </div>
                <aside className="practice-aside"><div className="section-heading"><div><div className="eyebrow">A GENTLE REMINDER</div><h2>Learning tip</h2></div><div className="tip-sun"><Icon name="spark" size={18} /></div></div><div className="practice-tip"><div className="tip-quote">“</div><p>Try saying each new word out loud before you flip the card.</p><span>It helps your memory <i>and</i> your pronunciation.</span><div className="tip-doodle">あ<span>・</span>ア</div></div>                <div className="week-progress"><div className="week-progress-head"><span>This week</span><span>{reviewedCount} cards reviewed today</span></div><div className="week-bars">{weekDays.map((day) => { const studied = studyDateSet.has(day.key); return <div key={day.key} className="week-day"><div className={`week-bar ${studied ? 'filled' : ''}`} style={{ height: studied ? '40px' : '12px' }} /><span>{day.label}</span></div> })}</div></div></aside>
              </section>
            </>
          )}
        </div>
      </main>
      <nav className="mobile-nav" aria-label="Mobile navigation">{[['Overview','home'],['Flashcards','cards'],['My decks','layers'],['Progress','chart']].map(([label, icon]) => <button key={label} className={activeNav === label ? 'active' : ''} onClick={() => selectNav(label)}><Icon name={icon} size={20} /><span>{label === 'Overview' ? 'Home' : label === 'My decks' ? 'Decks' : label}</span></button>)}</nav>

      {showDeckForm && <Modal title="Create a deck" subtitle="A little collection of words that matter to you." onClose={() => setShowDeckForm(false)}><form className="modal-form" onSubmit={createDeck}><label>Deck name<input name="name" required maxLength={40} placeholder="e.g. At the coffee shop" autoFocus /></label><label>A short description<input name="description" maxLength={90} placeholder="What are you learning?" /></label><div className="modal-actions"><button type="button" className="outline-button" onClick={() => setShowDeckForm(false)}>Cancel</button><button type="submit" className="primary-button"><Icon name="plus" size={17} /> Create deck</button></div></form></Modal>}
      {showCardForm && selectedDeck && <Modal title="Add a flashcard" subtitle={`Add a word to ${selectedDeck.name}.`} onClose={() => setShowCardForm(false)}><form className="modal-form card-form" onSubmit={createCard}><div className="form-pair"><label>English meaning<input name="english" required placeholder="e.g. To drink" /></label><label>Spanish meaning<input name="spanish" placeholder="e.g. Beber" /></label></div><div className="form-pair"><label>Hiragana / Katakana<input name="kana" required placeholder="のむ" /></label><label>Kanji <span className="optional">(optional)</span><input name="kanji" placeholder="飲む" /></label></div><div className="form-pair"><label>Reading <span className="optional">(optional)</span><input name="reading" placeholder="nomu" /></label><label>Example <span className="optional">(Japanese)</span><input name="example" placeholder="水を飲みます。" /></label></div><label>Example translation <span className="optional">(optional)</span><input name="exampleTranslation" placeholder="Bebo agua." /></label><div className="modal-actions"><button type="button" className="outline-button" onClick={() => setShowCardForm(false)}>Cancel</button><button type="submit" className="primary-button"><Icon name="plus" size={17} /> Add card</button></div></form></Modal>}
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

function DeckCard({ deck, onStudy, onSelect, selected }: { deck: Deck; onStudy: () => void; onSelect: () => void; selected: boolean }) {
  return <article className={`deck-card ${selected ? 'selected' : ''}`}><button className={`deck-card-art ${deck.color}`} onClick={onSelect} aria-label={`Select ${deck.name}`}><span className="deck-card-jp">{deck.color === 'coral' ? 'ことば' : deck.color === 'lavender' ? 'あいう' : '会話'}</span><span className="deck-card-mark">✳</span></button><div className="deck-card-content"><div className="deck-card-title"><h3>{deck.name}</h3><span>{deck.cards.length} cards</span></div><p>{deck.description}</p><button className="deck-card-study" onClick={onStudy}>Study deck <Icon name="arrow" size={15} /></button></div></article>
}

function DeckChoice({ deck, checked, onChange }: { deck: Deck; checked: boolean; onChange: () => void }) {
  return <label className="deck-choice-row"><input type="checkbox" checked={checked} onChange={onChange} /><span className={`deck-dot ${deck.color}`} /><span className="deck-choice-info"><strong>{deck.name}</strong><small>{deck.cards.length} cards</small></span></label>
}

function DeckRow({ deck, onClick }: { deck: Deck; onClick: () => void }) {
  const percentage = deck.cards.length ? Math.min(100, Math.round(deck.cards.reduce((sum, card) => sum + card.repetitions, 0) / deck.cards.length * 20)) : 0
  return <button className="deck-row" onClick={onClick}><span className={`deck-row-art ${deck.color}`}>{deck.color === 'coral' ? 'あ' : deck.color === 'lavender' ? 'い' : 'う'}</span><span className="deck-row-info"><strong>{deck.name}</strong><small>{deck.cards.length} cards · {percentage}% familiar</small></span><span className="deck-row-progress"><i style={{ width: `${percentage}%` }} /></span><span className="deck-row-arrow"><Icon name="chevron" size={18} /></span></button>
}

function CardList({ deck }: { deck: Deck }) {
  return <div className="card-list">{deck.cards.slice(0, 5).map((card) => <div className="card-list-row" key={card.id}><span className="card-list-kana">{card.kana}</span><span className="card-list-meaning">{card.english}<small>{card.spanish}</small></span><span className="card-list-kanji">{card.kanji || card.reading}</span></div>)}{deck.cards.length > 5 && <div className="card-list-more">and {deck.cards.length - 5} more cards</div>}{deck.cards.length === 0 && <div className="card-list-more">No cards yet — add your first one above.</div>}</div>
}

function Modal({ title, subtitle, onClose, children }: { title: string; subtitle: string; onClose: () => void; children: React.ReactNode }) {
  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}><section className="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title"><button className="modal-close" onClick={onClose} aria-label="Close"><Icon name="close" size={19} /></button><div className="eyebrow">MAKE IT YOURS</div><h2 id="modal-title">{title}</h2><p>{subtitle}</p>{children}</section></div>
}

export default App
