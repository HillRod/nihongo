import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { loadKanjiLibrary, saveKanjiLibrary } from './kanji-storage'
import type { KanjiDeck, KanjiLibraryData } from './kanji-storage'
import './kanji.css'

type KanjiEntry = {
  kanji: string
  unicode: string
  meanings: string[]
  on_readings: string[]
  kun_readings: string[]
  stroke_count: number
  grade: number | null
  jlpt: number | null
  heisig_en: string | null
}

type KanjiWordExample = {
  written: string[]
  readings: string[]
  meanings: string[]
}

const RESULTS_PER_PAGE = 48
const WORD_SHARD_COUNT = 32
const emptyLibrary: KanjiLibraryData = { decks: [] }
let kanjiIndexRequest: Promise<KanjiEntry[]> | null = null
const kanjiWordShardRequests = new Map<number, Promise<Record<string, KanjiWordExample[]>>>()

function loadKanjiIndex(): Promise<KanjiEntry[]> {
  if (!kanjiIndexRequest) {
    kanjiIndexRequest = fetch(`${import.meta.env.BASE_URL}kanji/kanjis.json`)
      .then(async (response) => {
        if (!response.ok) throw new Error(`Could not load the kanji dictionary (HTTP ${response.status}).`)
        const index = await response.json() as Record<string, KanjiEntry>
        return Object.values(index)
      })
      .catch((error: unknown) => {
        kanjiIndexRequest = null
        throw error
      })
  }
  return kanjiIndexRequest
}

function loadKanjiWordExamples(kanji: string): Promise<KanjiWordExample[]> {
  const shard = kanji.codePointAt(0)! % WORD_SHARD_COUNT
  let request = kanjiWordShardRequests.get(shard)
  if (!request) {
    request = fetch(`${import.meta.env.BASE_URL}kanji/words/${String(shard).padStart(2, '0')}.json`)
      .then(async (response) => {
        if (!response.ok) throw new Error(`Could not load vocabulary examples (HTTP ${response.status}).`)
        return await response.json() as Record<string, KanjiWordExample[]>
      })
      .catch((error: unknown) => {
        kanjiWordShardRequests.delete(shard)
        throw error
      })
    kanjiWordShardRequests.set(shard, request)
  }
  return request.then((words) => words[kanji] ?? [])
}

function makeId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

function shuffle<T>(items: T[]): T[] {
  const shuffled = [...items]
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1))
    const item = shuffled[index]
    shuffled[index] = shuffled[swapIndex]
    shuffled[swapIndex] = item
  }
  return shuffled
}

function isImportedKanjiDeck(value: unknown): value is KanjiDeck {
  if (typeof value !== 'object' || value === null) return false
  const deck = value as Record<string, unknown>
  return (
    typeof deck.id === 'string' &&
    typeof deck.name === 'string' &&
    typeof deck.description === 'string' &&
    Array.isArray(deck.kanji) &&
    deck.kanji.every((character: unknown) => typeof character === 'string')
  )
}

function parseKanjiDeckBundle(value: unknown): KanjiDeck[] {
  if (typeof value !== 'object' || value === null || !('decks' in value) || !Array.isArray(value.decks)) {
    throw new Error('Choose a Nihongo kanji deck JSON file with a decks array.')
  }
  const candidates: unknown[] = value.decks
  if (candidates.length === 0 || !candidates.every(isImportedKanjiDeck)) {
    throw new Error('This file contains an invalid kanji deck. No decks were imported.')
  }
  const ids = new Set<string>()
  return candidates.map((deck) => {
    let id = deck.id
    while (ids.has(id)) id = makeId()
    ids.add(id)
    return { id, name: deck.name, description: deck.description, kanji: [...new Set(deck.kanji)] }
  })
}

function matchesSearch(entry: KanjiEntry, query: string): boolean {
  const searchText = [
    entry.kanji,
    entry.meanings.join(' '),
    entry.heisig_en ?? '',
    entry.on_readings.join(' '),
    entry.kun_readings.join(' '),
  ].join(' ').toLocaleLowerCase()
  return searchText.includes(query.toLocaleLowerCase())
}

function normalizeReading(reading: string): string {
  return reading.toLocaleLowerCase().replace(/[\s.\-・]/gu, '')
}

function searchRank(entry: KanjiEntry, query: string): number {
  const normalizedQuery = query.toLocaleLowerCase().trim()
  const normalizedReadingQuery = normalizeReading(query)
  const meanings = [...entry.meanings, entry.heisig_en ?? ''].map((meaning) => meaning.toLocaleLowerCase())
  const readings = [...entry.on_readings, ...entry.kun_readings].map(normalizeReading)

  if (entry.kanji.toLocaleLowerCase() === normalizedQuery) return 0
  if (meanings.includes(normalizedQuery) || readings.includes(normalizedReadingQuery)) return 1
  if (
    meanings.some((meaning) => meaning.startsWith(normalizedQuery)) ||
    readings.some((reading) => reading.startsWith(normalizedReadingQuery))
  ) return 2
  return 3
}

function commonnessRank(entry: KanjiEntry): number {
  if (entry.jlpt !== null) return 5 - entry.jlpt
  if (entry.grade !== null) return 5
  return 6
}

function svgPath(entry: KanjiEntry, kaisho: boolean): string {
  const filename = `${entry.unicode.toLowerCase().padStart(5, '0')}${kaisho ? '-Kaisho' : ''}.svg`
  return `${import.meta.env.BASE_URL}kanji/svg/${filename}`
}

function KanjiModal({ title, subtitle, onClose, children, className = '', confirmation = false, closeOnEscape = true }: {
  title: string
  subtitle?: string
  onClose: () => void
  children: React.ReactNode
  className?: string
  confirmation?: boolean
  closeOnEscape?: boolean
}) {
  const titleId = useId()

  useEffect(() => {
    if (!closeOnEscape) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [closeOnEscape, onClose])

  return (
    <div className={`kanji-modal-backdrop ${confirmation ? 'confirmation' : ''}`} onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <section className={`kanji-modal ${className}`} role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <header className="kanji-modal-header">
          <div><h2 id={titleId}>{title}</h2>{subtitle && <p>{subtitle}</p>}</div>
          <button type="button" className="kanji-modal-close" onClick={onClose} aria-label="Close dialog">×</button>
        </header>
        {children}
      </section>
    </div>
  )
}

function WritingPad({ entry }: { entry: KanjiEntry }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [showGuide, setShowGuide] = useState(true)
  const [kaisho, setKaisho] = useState(false)
  const [guideFailed, setGuideFailed] = useState(false)
  const [kaishoAvailable, setKaishoAvailable] = useState(true)

  const clearCanvas = () => {
    const canvas = canvasRef.current
    if (!canvas) return
    const context = canvas.getContext('2d')
    context?.clearRect(0, 0, canvas.width, canvas.height)
  }

  const draw = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = event.currentTarget
    const bounds = canvas.getBoundingClientRect()
    const x = (event.clientX - bounds.left) * canvas.width / bounds.width
    const y = (event.clientY - bounds.top) * canvas.height / bounds.height
    const context = canvas.getContext('2d')
    if (!context) return
    if (event.type === 'pointerdown') {
      canvas.setPointerCapture(event.pointerId)
      context.beginPath()
      context.moveTo(x, y)
    } else {
      context.lineTo(x, y)
      context.strokeStyle = getComputedStyle(canvas).getPropertyValue('--accent').trim()
      context.lineWidth = 6
      context.lineCap = 'round'
      context.lineJoin = 'round'
      context.stroke()
    }
  }

  const handleGuideError = () => {
    if (kaisho) {
      setKaisho(false)
      setKaishoAvailable(false)
      return
    }
    setGuideFailed(true)
  }

  return (
    <div className="kanji-writing">
      <div className="kanji-writing-tools">
        <span>Write over the stroke guide</span>
        <div>
          <button type="button" className="kanji-quiet-button" onClick={() => setShowGuide((visible) => !visible)}>{showGuide ? 'Hide guide' : 'Show guide'}</button>
          <button type="button" className="kanji-quiet-button" onClick={clearCanvas}>Clear</button>
        </div>
      </div>
      <div className="kanji-writing-board">
        {showGuide && !guideFailed && <img className="kanji-stroke-guide" src={svgPath(entry, kaisho)} alt={`Stroke order for ${entry.kanji}`} onError={handleGuideError} />}
        <canvas
          ref={canvasRef}
          width={360}
          height={360}
          aria-label={`Drawing area for ${entry.kanji}`}
          onPointerDown={draw}
          onPointerMove={(event) => { if (event.buttons !== 0) draw(event) }}
        />
        {guideFailed && <span className="kanji-guide-missing">Stroke guide not available for this character.</span>}
      </div>
      <div className="kanji-writing-footer">
        <span>{entry.stroke_count} strokes · {kaisho ? 'Kaisho form' : 'Standard form'}</span>
        <button type="button" className="kanji-quiet-button" disabled={!kaishoAvailable} onClick={() => { setGuideFailed(false); setKaisho((current) => !current) }}>{!kaishoAvailable ? 'Kaisho unavailable' : kaisho ? 'Show standard form' : 'Try Kaisho form'}</button>
      </div>
      <div className="kanji-attribution">
        <a href="https://kanjivg.tagaini.net/" target="_blank" rel="noreferrer">KanjiVG · CC BY-SA 3.0</a>
        <a href="https://kanjiapi.dev/" target="_blank" rel="noreferrer">Dictionary: KanjiAPI.dev</a>
      </div>
    </div>
  )
}

function KanjiDetails({ entry, onAdd, onCreateDeck, decks, selectedDeckId, onDeckChange }: {
  entry: KanjiEntry
  onAdd: () => void
  onCreateDeck: () => void
  decks: KanjiDeck[]
  selectedDeckId: string
  onDeckChange: (deckId: string) => void
}) {
  const alreadyAdded = decks.find((deck) => deck.id === selectedDeckId)?.kanji.includes(entry.kanji) ?? false
  return (
    <section className="kanji-detail" aria-labelledby="kanji-detail-heading">
      <div className="kanji-detail-main">
        <div className="kanji-detail-heading">
          <span className="kanji-detail-character">{entry.kanji}</span>
          <div>
            <div className="kanji-eyebrow">KANJI DETAILS</div>
            <h2 id="kanji-detail-heading">{entry.meanings.join(' · ') || 'Meaning not listed'}</h2>
            <p>{entry.stroke_count} strokes{entry.grade ? ` · Grade ${entry.grade}` : ''}{entry.jlpt ? ` · JLPT N${entry.jlpt}` : ''}</p>
          </div>
        </div>
        <div className="kanji-reading-grid">
          <div><span>On’yomi</span><strong>{entry.on_readings.join('、') || '—'}</strong></div>
          <div><span>Kun’yomi</span><strong>{entry.kun_readings.join('、') || '—'}</strong></div>
        </div>
        <KanjiWordExamples key={entry.kanji} kanji={entry.kanji} />
        <div className="kanji-add-row">
          <label htmlFor="kanji-add-deck">Add this kanji to a deck</label>
          {decks.length ? <>
            <select id="kanji-add-deck" value={selectedDeckId} onChange={(event) => onDeckChange(event.target.value)}>
              {decks.map((deck) => <option key={deck.id} value={deck.id}>{deck.name}</option>)}
            </select>
            <button type="button" className="kanji-primary-button" onClick={onAdd} disabled={alreadyAdded}>{alreadyAdded ? 'Already in deck' : 'Add to deck'}</button>
          </> : <button type="button" className="kanji-quiet-button" onClick={onCreateDeck}>Create a kanji deck</button>}
        </div>
      </div>
      <WritingPad key={entry.kanji} entry={entry} />
    </section>
  )
}

function KanjiWordExamples({ kanji }: { kanji: string }) {
  const [examples, setExamples] = useState<KanjiWordExample[] | null>(null)
  const [loadError, setLoadError] = useState('')
  const [loading, setLoading] = useState(false)

  const loadExamples = () => {
    setLoading(true)
    setLoadError('')
    loadKanjiWordExamples(kanji).then((result) => {
      setExamples(result)
      setLoading(false)
    }).catch((error: unknown) => {
      setLoadError(error instanceof Error ? error.message : 'Could not load vocabulary examples.')
      setLoading(false)
    })
  }

  return (
    <details className="kanji-usage" onToggle={(event) => {
      if (event.currentTarget.open && examples === null && !loading && !loadError) loadExamples()
    }}>
      <summary>Vocabulary and usage</summary>
      {loading && <p className="kanji-usage-status">Loading examples…</p>}
      {loadError && <p className="kanji-usage-status" role="alert">{loadError} <button type="button" className="kanji-quiet-button" onClick={loadExamples}>Try again</button></p>}
      {examples?.length === 0 && <p className="kanji-usage-status">No usage examples are available for this kanji.</p>}
      {examples && examples.length > 0 && (
        <ul className="kanji-usage-list">
          {examples.map((example, index) => (
            <li key={`${example.written[0]}-${index}`}>
              <div><strong>{example.written.join(' / ')}</strong><span>{example.readings.join(' / ')}</span></div>
              <p>{example.meanings.join('; ')}</p>
            </li>
          ))}
        </ul>
      )}
    </details>
  )
}

function KanjiDeckChoice({ deck, checked, onChange }: { deck: KanjiDeck; checked: boolean; onChange: () => void }) {
  return (
    <label className="kanji-deck-choice">
      <input type="checkbox" checked={checked} onChange={onChange} />
      <span><strong>{deck.name}</strong><small>{deck.kanji.length} kanji{deck.description ? ` · ${deck.description}` : ''}</small></span>
    </label>
  )
}

export default function KanjiModule({ active }: { active: boolean }) {
  const [entries, setEntries] = useState<KanjiEntry[]>([])
  const [library, setLibrary] = useState<KanjiLibraryData>(emptyLibrary)
  const [dataReady, setDataReady] = useState(false)
  const [loadError, setLoadError] = useState('')
  const [saveError, setSaveError] = useState('')
  const [loadAttempt, setLoadAttempt] = useState(0)
  const [saveAttempt, setSaveAttempt] = useState(0)
  const [query, setQuery] = useState('')
  const [jlptFilter, setJlptFilter] = useState('all')
  const [gradeFilter, setGradeFilter] = useState('all')
  const [condensedView, setCondensedView] = useState(false)
  const [page, setPage] = useState(0)
  const [selectedKanji, setSelectedKanji] = useState('')
  const [selectedDeckId, setSelectedDeckId] = useState('')
  const [selectedStudyDeckIds, setSelectedStudyDeckIds] = useState<string[]>([])
  const [studyCardLimit, setStudyCardLimit] = useState(10)
  const [confirmDeleteDeckId, setConfirmDeleteDeckId] = useState('')
  const [browsingDeckId, setBrowsingDeckId] = useState('')
  const [kanjiPendingDelete, setKanjiPendingDelete] = useState<{ deckId: string; character: string } | null>(null)
  const [showDeckForm, setShowDeckForm] = useState(false)
  const [showExportModal, setShowExportModal] = useState(false)
  const [exportSelectedIds, setExportSelectedIds] = useState<string[]>([])
  const [showImportModal, setShowImportModal] = useState(false)
  const [importPreview, setImportPreview] = useState<KanjiDeck[]>([])
  const [importSelectedIds, setImportSelectedIds] = useState<string[]>([])
  const [importMode, setImportMode] = useState<'merge' | 'replace'>('merge')
  const [confirmReplace, setConfirmReplace] = useState(false)
  const [studyQueue, setStudyQueue] = useState<string[]>([])
  const [studyIndex, setStudyIndex] = useState(0)
  const [notice, setNotice] = useState('')
  const kanjiImportRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!active || entries.length) return
    let cancelled = false
    Promise.all([loadKanjiIndex(), loadKanjiLibrary()]).then(([index, saved]) => {
      if (cancelled) return
      setEntries(index)
      setLibrary(saved)
      setSelectedDeckId(saved.decks[0]?.id ?? '')
      setSelectedStudyDeckIds(saved.decks[0] ? [saved.decks[0].id] : [])
      setDataReady(true)
      setLoadError('')
    }).catch((loadError: unknown) => {
      if (!cancelled) setLoadError(loadError instanceof Error ? loadError.message : 'Could not open the kanji library.')
    })
    return () => { cancelled = true }
  }, [active, entries.length, loadAttempt])

  useEffect(() => {
    if (!dataReady) return
    let activeSave = true
    saveKanjiLibrary(library).then(() => {
      if (activeSave) setSaveError('')
    }).catch((saveError: unknown) => {
      if (activeSave) setSaveError(saveError instanceof Error ? saveError.message : 'Could not save your kanji library.')
    })
    return () => { activeSave = false }
  }, [library, dataReady, saveAttempt])

  const filteredEntries = useMemo(() => {
    const normalizedQuery = query.trim()
    const matches = entries.filter((entry) => (
      (!normalizedQuery || matchesSearch(entry, normalizedQuery)) &&
      (jlptFilter === 'all' || entry.jlpt === Number(jlptFilter)) &&
      (gradeFilter === 'all' || entry.grade === Number(gradeFilter))
    ))
    if (!normalizedQuery) {
      return matches.slice().sort((a, b) => (
        (b.jlpt ?? 0) - (a.jlpt ?? 0) ||
        a.stroke_count - b.stroke_count ||
        commonnessRank(a) - commonnessRank(b) ||
        a.kanji.localeCompare(b.kanji)
      ))
    }
    const relevanceOrder = matches.slice().sort((a, b) => (
      searchRank(a, normalizedQuery) - searchRank(b, normalizedQuery) ||
      commonnessRank(a) - commonnessRank(b) ||
      a.stroke_count - b.stroke_count ||
      a.kanji.localeCompare(b.kanji)
    ))
    const [bestMatch, ...otherMatches] = relevanceOrder
    return bestMatch ? [
      bestMatch,
      ...otherMatches.sort((a, b) => (
        a.stroke_count - b.stroke_count ||
        searchRank(a, normalizedQuery) - searchRank(b, normalizedQuery) ||
        commonnessRank(a) - commonnessRank(b) ||
        a.kanji.localeCompare(b.kanji)
      )),
    ] : []
  }, [entries, query, jlptFilter, gradeFilter])
  const pageCount = Math.max(1, Math.ceil(filteredEntries.length / RESULTS_PER_PAGE))
  const currentPage = Math.min(page, pageCount - 1)
  const visibleEntries = filteredEntries.slice(currentPage * RESULTS_PER_PAGE, (currentPage + 1) * RESULTS_PER_PAGE)
  const visibleGroups = useMemo(() => {
    if (query.trim()) return [{ key: 'search-results', label: '', entries: visibleEntries }]

    const groups = new Map<string, { label: string; entries: KanjiEntry[] }>()
    for (const entry of visibleEntries) {
      const key = entry.jlpt === null ? 'unclassified' : `N${entry.jlpt}`
      const group = groups.get(key) ?? { label: entry.jlpt === null ? 'Other kanji' : `JLPT N${entry.jlpt}`, entries: [] }
      group.entries.push(entry)
      groups.set(key, group)
    }
    return Array.from(groups, ([key, group]) => ({ key, ...group }))
  }, [visibleEntries, query])
  const entriesByKanji = useMemo(() => new Map(entries.map((entry) => [entry.kanji, entry])), [entries])
  const selectedEntry = entriesByKanji.get(selectedKanji)
  const selectedDeck = library.decks.find((deck) => deck.id === selectedDeckId)
  const browsingDeck = library.decks.find((deck) => deck.id === browsingDeckId)
  const selectedStudyDecks = library.decks.filter((deck) => selectedStudyDeckIds.includes(deck.id))
  const availableStudyEntries = Array.from(new Set(selectedStudyDecks.flatMap((deck) => deck.kanji)))
    .map((character) => entriesByKanji.get(character))
    .filter((entry): entry is KanjiEntry => Boolean(entry))
  const sessionStudyCount = Math.min(studyCardLimit, availableStudyEntries.length)
  const studyEntries = studyQueue.map((character) => entriesByKanji.get(character)).filter((entry): entry is KanjiEntry => Boolean(entry))
  const currentStudyEntry = studyEntries[studyIndex]
  const isStudying = studyQueue.length > 0
  const studyDeckLabel = selectedStudyDecks.length === 1 ? selectedStudyDecks[0].name : `${selectedStudyDecks.length} decks`

  const createDeck = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const name = String(form.get('name') ?? '').trim()
    if (!name) return
    const deck: KanjiDeck = {
      id: makeId(),
      name,
      description: String(form.get('description') ?? '').trim(),
      kanji: [],
    }
    setLibrary((current) => ({ ...current, decks: [...current.decks, deck] }))
    setSelectedDeckId(deck.id)
    setShowDeckForm(false)
  }

  const exportKanjiDecks = () => {
    const decks = library.decks.filter((deck) => exportSelectedIds.includes(deck.id))
    if (decks.length === 0) {
      setNotice('Select at least one kanji deck to export.')
      return
    }
    const blob = new Blob([JSON.stringify({ version: 1, exportedAt: new Date().toISOString(), decks }, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `nihongo-kanji-decks-${decks.length === library.decks.length ? 'all' : 'selected'}.json`
    document.body.append(link)
    link.click()
    link.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    setShowExportModal(false)
    setNotice(`Exported ${decks.length} kanji ${decks.length === 1 ? 'deck' : 'decks'} as JSON.`)
  }

  const importKanjiDeckFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget
    const file = input.files?.[0]
    if (!file) return
    try {
      const decks = parseKanjiDeckBundle(JSON.parse(await file.text()) as unknown)
      setImportPreview(decks)
      setImportSelectedIds(decks.map((deck) => deck.id))
      setImportMode('merge')
      setConfirmReplace(false)
      setShowImportModal(true)
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'The selected kanji deck file could not be imported.')
    } finally {
      input.value = ''
    }
  }

  const applyKanjiImport = () => {
    const selected = importPreview.filter((deck) => importSelectedIds.includes(deck.id))
    if (selected.length === 0) {
      setNotice('Select at least one kanji deck to import.')
      return
    }
    if (importMode === 'replace' && !confirmReplace) return

    const ids = new Set(importMode === 'merge' ? library.decks.map((deck) => deck.id) : [])
    const imported = selected.map((deck) => {
      let id = deck.id
      while (ids.has(id)) id = makeId()
      ids.add(id)
      return { ...deck, id }
    })
    setLibrary((current) => ({
      ...current,
      decks: importMode === 'replace' ? imported : [...current.decks, ...imported],
    }))
    setSelectedDeckId(imported[0].id)
    setConfirmDeleteDeckId('')
    setBrowsingDeckId('')
    setSelectedStudyDeckIds(importMode === 'replace' ? imported.map((deck) => deck.id) : selectedStudyDeckIds)
    setStudyQueue([])
    setStudyIndex(0)
    setShowImportModal(false)
    setImportPreview([])
    setNotice(`${importMode === 'replace' ? 'Replaced your kanji library with' : 'Imported'} ${imported.length} ${imported.length === 1 ? 'deck' : 'decks'}.`)
  }

  const addSelectedKanji = () => {
    if (!selectedEntry || !selectedDeck) return
    if (selectedDeck.kanji.includes(selectedEntry.kanji)) {
      setNotice(`${selectedEntry.kanji} is already in ${selectedDeck.name}.`)
      return
    }
    setLibrary((current) => ({
      ...current,
      decks: current.decks.map((deck) => deck.id === selectedDeck.id ? { ...deck, kanji: [...deck.kanji, selectedEntry.kanji] } : deck),
    }))
    setNotice(`Added ${selectedEntry.kanji} to ${selectedDeck.name}.`)
  }

  const requestKanjiRemoval = (deck: KanjiDeck, character: string) => {
    setKanjiPendingDelete({ deckId: deck.id, character })
  }

  const confirmKanjiRemoval = () => {
    if (!kanjiPendingDelete) return
    const deck = library.decks.find((item) => item.id === kanjiPendingDelete.deckId)
    if (!deck || !deck.kanji.includes(kanjiPendingDelete.character)) {
      setKanjiPendingDelete(null)
      return
    }
    setLibrary((current) => ({
      ...current,
      decks: current.decks.map((item) => item.id === deck.id
        ? { ...item, kanji: item.kanji.filter((kanji) => kanji !== kanjiPendingDelete.character) }
        : item),
    }))
    setNotice(`Removed ${kanjiPendingDelete.character} from ${deck.name}.`)
    setKanjiPendingDelete(null)
  }

  const deleteKanjiDeck = (deck: KanjiDeck) => {
    if (confirmDeleteDeckId !== deck.id) {
      setConfirmDeleteDeckId(deck.id)
      return
    }
    const remainingDecks = library.decks.filter((item) => item.id !== deck.id)
    setLibrary((current) => ({ ...current, decks: current.decks.filter((item) => item.id !== deck.id) }))
    setSelectedDeckId(remainingDecks[0]?.id ?? '')
    setSelectedStudyDeckIds((ids) => ids.filter((id) => id !== deck.id))
    setConfirmDeleteDeckId('')
    setNotice(`Deleted ${deck.name}.`)
  }

  const beginStudy = (deck: KanjiDeck) => {
    if (!deck.kanji.length) {
      setNotice('Add kanji to this deck before starting a study session.')
      return
    }
    setBrowsingDeckId('')
    setSelectedStudyDeckIds([deck.id])
    const entriesToStudy = Array.from(new Set(deck.kanji))
      .map((character) => entriesByKanji.get(character))
      .filter((entry): entry is KanjiEntry => Boolean(entry))
    if (!entriesToStudy.length) {
      setNotice('This deck has no kanji available in the dictionary.')
      return
    }
    const queue = shuffle(entriesToStudy).slice(0, Math.min(studyCardLimit, entriesToStudy.length)).map((entry) => entry.kanji)
    setStudyQueue(queue)
    setStudyIndex(0)
  }

  const beginSelectedStudy = () => {
    if (availableStudyEntries.length === 0) {
      setNotice('Choose at least one kanji deck that contains characters to study.')
      return
    }
    setStudyQueue(shuffle(availableStudyEntries).slice(0, sessionStudyCount).map((entry) => entry.kanji))
    setStudyIndex(0)
    setBrowsingDeckId('')
  }

  const closeStudy = () => {
    setStudyQueue([])
    setStudyIndex(0)
  }

  return (
    <section className="kanji-module" aria-label="Kanji library">
      {!isStudying && <div className="kanji-page-heading">
        <div>
          <div className="kanji-eyebrow">YOUR KANJI WORKSPACE</div>
          <h1>Kanji library<span>.</span></h1>
          <p>Look up meanings, build your own decks, and practice writing by hand.</p>
        </div>
      </div>}

      {loadError && <div className="kanji-alert" role="alert">{loadError}<button type="button" onClick={() => { setLoadError(''); setLoadAttempt((attempt) => attempt + 1) }}>Retry</button></div>}
      {saveError && <div className="kanji-alert" role="alert">{saveError}<button type="button" onClick={() => setSaveAttempt((attempt) => attempt + 1)}>Retry saving</button></div>}
      {showDeckForm && <KanjiModal title="Create a kanji deck" subtitle="Start a collection just for the characters you want to learn." onClose={() => setShowDeckForm(false)} className="kanji-create-modal">
        <form className="kanji-deck-form" onSubmit={createDeck}>
          <label>Deck name<input name="name" required maxLength={40} placeholder="e.g. N5 essentials" autoFocus /></label>
          <label>Description <span>(optional)</span><input name="description" maxLength={90} placeholder="A short note about this collection" /></label>
          <div><button type="button" className="kanji-quiet-button" onClick={() => setShowDeckForm(false)}>Cancel</button><button type="submit" className="kanji-primary-button">Create deck</button></div>
        </form>
      </KanjiModal>}

      {showExportModal && <KanjiModal title="Export kanji decks" subtitle="Choose which decks to back up or move to another device." onClose={() => setShowExportModal(false)} className="kanji-transfer-modal">
        <div className="kanji-transfer-selection-toolbar">
          <label><input type="checkbox" checked={library.decks.length > 0 && exportSelectedIds.length === library.decks.length} onChange={() => setExportSelectedIds(exportSelectedIds.length === library.decks.length ? [] : library.decks.map((deck) => deck.id))} />Select all decks</label>
          <span>{exportSelectedIds.length} selected</span>
        </div>
        <div className="kanji-deck-choice-list">
          {library.decks.map((deck) => <KanjiDeckChoice key={deck.id} deck={deck} checked={exportSelectedIds.includes(deck.id)} onChange={() => setExportSelectedIds((ids) => ids.includes(deck.id) ? ids.filter((id) => id !== deck.id) : [...ids, deck.id])} />)}
        </div>
        <div className="kanji-modal-actions"><button type="button" className="kanji-quiet-button" onClick={() => setShowExportModal(false)}>Cancel</button><button type="button" className="kanji-primary-button" disabled={exportSelectedIds.length === 0} onClick={exportKanjiDecks}>Export selected</button></div>
      </KanjiModal>}

      {showImportModal && <KanjiModal title="Import kanji decks" subtitle={`${importPreview.length} ${importPreview.length === 1 ? 'deck' : 'decks'} found. Choose which ones to add.`} onClose={() => setShowImportModal(false)} className="kanji-transfer-modal">
        <div className="kanji-transfer-selection-toolbar">
          <label><input type="checkbox" checked={importPreview.length > 0 && importSelectedIds.length === importPreview.length} onChange={() => setImportSelectedIds(importSelectedIds.length === importPreview.length ? [] : importPreview.map((deck) => deck.id))} />Select all decks</label>
          <span>{importSelectedIds.length} selected</span>
        </div>
        <div className="kanji-deck-choice-list">
          {importPreview.map((deck) => <KanjiDeckChoice key={deck.id} deck={deck} checked={importSelectedIds.includes(deck.id)} onChange={() => setImportSelectedIds((ids) => ids.includes(deck.id) ? ids.filter((id) => id !== deck.id) : [...ids, deck.id])} />)}
        </div>
        <fieldset className="kanji-import-mode-options">
          <legend>How should these decks be added?</legend>
          <label><input type="radio" name="kanji-import-mode" checked={importMode === 'merge'} onChange={() => { setImportMode('merge'); setConfirmReplace(false) }} /><span><strong>Add to my library</strong><small>Keep your decks and add the selected ones.</small></span></label>
          <label><input type="radio" name="kanji-import-mode" checked={importMode === 'replace'} onChange={() => { setImportMode('replace'); setConfirmReplace(false) }} /><span><strong>Replace my kanji library</strong><small>Replace all kanji decks with only the decks selected above.</small></span></label>
        </fieldset>
        {importMode === 'replace' && <div className="kanji-replace-warning">
          <strong>This will replace all kanji decks in this browser.</strong>
          <span>This cannot be undone. Export a backup first if you may need your current decks.</span>
          <label><input type="checkbox" checked={confirmReplace} onChange={(event) => setConfirmReplace(event.target.checked)} />I understand and want to replace my kanji library.</label>
        </div>}
        <div className="kanji-modal-actions"><button type="button" className="kanji-quiet-button" onClick={() => setShowImportModal(false)}>Cancel</button><button type="button" className={importMode === 'replace' ? 'kanji-delete-button' : 'kanji-primary-button'} disabled={importSelectedIds.length === 0 || (importMode === 'replace' && !confirmReplace)} onClick={applyKanjiImport}>{importMode === 'replace' ? 'Replace library' : 'Import selected'}</button></div>
      </KanjiModal>}

      {active && !entries.length && !loadError && <div className="kanji-loading" role="status"><span className="kanji-loader" />Loading the kanji dictionary and your decks…</div>}

      {entries.length > 0 && !loadError && !isStudying && <section className="kanji-study-setup">
        <div className="kanji-study-setup-heading">
          <div><div className="kanji-eyebrow">ACTIVE RECALL</div><h2>Plan a kanji session</h2><p>Choose one or more decks and set how many characters to study. Cards will be shuffled.</p></div>
          <button type="button" className="kanji-primary-button" disabled={sessionStudyCount === 0} onClick={beginSelectedStudy}>Start session · {sessionStudyCount}</button>
        </div>
        <div className="kanji-study-selection-toolbar">
          <span>{selectedStudyDecks.length} of {library.decks.length} decks selected</span>
          <button type="button" className="kanji-quiet-button" disabled={!library.decks.length} onClick={() => setSelectedStudyDeckIds(selectedStudyDecks.length === library.decks.length ? [] : library.decks.map((deck) => deck.id))}>{selectedStudyDecks.length === library.decks.length ? 'Clear selection' : 'Select all decks'}</button>
        </div>
        {library.decks.length ? <div className="kanji-study-deck-list">
          {library.decks.map((deck) => <label className="kanji-study-deck-option" key={deck.id}>
            <input type="checkbox" checked={selectedStudyDeckIds.includes(deck.id)} onChange={() => setSelectedStudyDeckIds((ids) => ids.includes(deck.id) ? ids.filter((id) => id !== deck.id) : [...ids, deck.id])} />
            <span><strong>{deck.name}</strong><small>{deck.kanji.length} kanji</small></span>
          </label>)}
        </div> : <p className="kanji-study-empty">Create a kanji deck and add characters to start studying.</p>}
        <div className="kanji-study-count-control">
          <label htmlFor="kanji-study-count">Characters in this session <strong>{sessionStudyCount}</strong></label>
          <input id="kanji-study-count" type="range" min="1" max={Math.max(availableStudyEntries.length, 1)} value={sessionStudyCount || 1} disabled={availableStudyEntries.length === 0} onChange={(event) => setStudyCardLimit(Number(event.target.value))} />
          <div><span>1</span><span>{availableStudyEntries.length} available</span></div>
        </div>
      </section>}

      {entries.length > 0 && !loadError && !isStudying && <div className="kanji-library-layout">
        <div className="kanji-browser">
          <div className="kanji-search-row">
            <label className="kanji-search"><span aria-hidden="true">⌕</span><input value={query} onChange={(event) => { setQuery(event.target.value); setPage(0) }} placeholder="Search kanji, meanings, or readings" aria-label="Search kanji, meanings, or readings" /></label>
            <label className="kanji-filter">JLPT
              <select value={jlptFilter} onChange={(event) => { setJlptFilter(event.target.value); setPage(0) }}>
                <option value="all">All levels</option>
                {[5, 4, 3, 2, 1].map((level) => <option key={level} value={level}>N{level}</option>)}
              </select>
            </label>
            <label className="kanji-filter">Grade
              <select value={gradeFilter} onChange={(event) => { setGradeFilter(event.target.value); setPage(0) }}>
                <option value="all">All grades</option>
                {[1, 2, 3, 4, 5, 6, 8].map((grade) => <option key={grade} value={grade}>Grade {grade}</option>)}
              </select>
            </label>
          </div>
          <div className="kanji-results-heading">
            <span>{filteredEntries.length.toLocaleString()} kanji</span>
            <div className="kanji-results-actions">
              <span>Choose a character to explore</span>
              <button type="button" className="kanji-quiet-button kanji-view-toggle" aria-pressed={condensedView} onClick={() => setCondensedView((current) => !current)}>Compact view</button>
            </div>
          </div>
          {visibleEntries.length ? visibleGroups.map((group) => <section className="kanji-level-group" key={group.key}>
            {group.label && <h3 className="kanji-level-heading">{group.label}</h3>}
            <div className={`kanji-grid ${condensedView ? 'condensed' : ''}`}>
              {group.entries.map((entry) => <button type="button" key={entry.kanji} className={`kanji-tile ${entry.kanji === selectedKanji ? 'selected' : ''}`} onClick={() => setSelectedKanji(entry.kanji)} aria-pressed={entry.kanji === selectedKanji}>
                <span className="kanji-tile-character">{entry.kanji}</span>
                {!condensedView && <>
                  <span className="kanji-tile-meaning">{entry.meanings[0] || '—'}</span>
                  <span className="kanji-tile-meta">{entry.stroke_count} strokes{entry.jlpt ? ` · N${entry.jlpt}` : ''}</span>
                </>}
              </button>)}
            </div>
          </section>) : <div className="kanji-empty">No kanji match those search terms and filters.</div>}
          {filteredEntries.length > RESULTS_PER_PAGE && <nav className="kanji-pagination" aria-label="Kanji results pages">
            <button type="button" disabled={page === 0} onClick={() => setPage((current) => current - 1)}>Previous</button>
            <span>Page {currentPage + 1} of {pageCount}</span>
            <button type="button" disabled={currentPage >= pageCount - 1} onClick={() => setPage((current) => current + 1)}>Next</button>
          </nav>}
        </div>

        <aside className="kanji-decks">
          <div className="kanji-decks-heading">
            <div><div className="kanji-eyebrow">YOUR COLLECTIONS</div><h2>Kanji decks</h2></div>
            <div className="kanji-decks-controls">
              <button type="button" aria-label="Export kanji decks as JSON" title="Export JSON" disabled={!library.decks.length} onClick={() => { setExportSelectedIds(library.decks.map((deck) => deck.id)); setShowExportModal(true) }}>↓</button>
              <button type="button" aria-label="Import kanji decks from a file" title="Import file" onClick={() => kanjiImportRef.current?.click()}>↑</button>
              <button type="button" aria-label="Create a kanji deck" title="Create a kanji deck" onClick={() => setShowDeckForm(true)}>＋</button>
            </div>
            <input ref={kanjiImportRef} type="file" accept="application/json,.json" hidden onChange={importKanjiDeckFile} />
          </div>
          {library.decks.length ? library.decks.map((deck) => <button type="button" className={`kanji-deck-row ${selectedDeckId === deck.id ? 'active' : ''}`} key={deck.id} aria-label={`Browse ${deck.name}`} onClick={() => { setSelectedDeckId(deck.id); setBrowsingDeckId(deck.id) }}>
            <span className="kanji-deck-symbol">漢</span><span className="kanji-deck-info"><strong>{deck.name}</strong><small>{deck.kanji.length} kanji</small></span><span className="kanji-deck-arrow">›</span>
          </button>) : <p className="kanji-empty-decks">Your kanji decks live separately from your vocabulary flashcards.</p>}
          {selectedDeck && <>
            <div className="kanji-deck-selected">
              <strong>{selectedDeck.name}</strong>
              <span>{selectedDeck.description || 'Your personal kanji collection'}</span>
              <div className="kanji-deck-actions">
                <button type="button" className="kanji-quiet-button" onClick={() => setBrowsingDeckId(selectedDeck.id)}>Browse deck</button>
                <button type="button" className="kanji-primary-button" disabled={!selectedDeck.kanji.length} onClick={() => beginStudy(selectedDeck)}>Study deck · {selectedDeck.kanji.length}</button>
                {confirmDeleteDeckId === selectedDeck.id ? <>
                  <button type="button" className="kanji-quiet-button" onClick={() => setConfirmDeleteDeckId('')}>Keep deck</button>
                  <button type="button" className="kanji-delete-button" onClick={() => deleteKanjiDeck(selectedDeck)}>Delete deck</button>
                </> : <button type="button" className="kanji-quiet-button" onClick={() => deleteKanjiDeck(selectedDeck)}>Delete deck</button>}
              </div>
            </div>
          </>}
        </aside>
      </div>}

      {selectedEntry && !showDeckForm && !browsingDeck && !isStudying && <KanjiModal
        title={`${selectedEntry.kanji} · ${selectedEntry.meanings[0] || 'Kanji details'}`}
        onClose={() => setSelectedKanji('')}
        className="kanji-detail-modal"
      >
        <KanjiDetails
          entry={selectedEntry}
          decks={library.decks}
          selectedDeckId={selectedDeckId}
          onDeckChange={setSelectedDeckId}
          onAdd={addSelectedKanji}
          onCreateDeck={() => setShowDeckForm(true)}
        />
      </KanjiModal>}

      {browsingDeck && !showDeckForm && !isStudying && <KanjiModal
        title={browsingDeck.name}
        subtitle={browsingDeck.description || 'Your personal kanji collection'}
        onClose={() => setBrowsingDeckId('')}
        closeOnEscape={!kanjiPendingDelete}
        className="kanji-browse-modal"
      >
        <div className="kanji-browse-toolbar">
          <span>{browsingDeck.kanji.length} {browsingDeck.kanji.length === 1 ? 'kanji' : 'kanji'} in this deck</span>
          <button type="button" className="kanji-primary-button" disabled={!browsingDeck.kanji.length} onClick={() => beginStudy(browsingDeck)}>Study deck</button>
        </div>
        {browsingDeck.kanji.length ? <div className="kanji-browse-list">
          {browsingDeck.kanji.map((character) => {
            const entry = entriesByKanji.get(character)
            return <article className="kanji-browse-item" key={character}>
              <button type="button" className="kanji-browse-character" onClick={() => { setBrowsingDeckId(''); setSelectedKanji(character) }}>{character}</button>
              <div><strong>{entry?.meanings[0] || 'Meaning not listed'}</strong><span>{entry?.stroke_count ?? '—'} strokes{entry?.jlpt ? ` · JLPT N${entry.jlpt}` : ''}</span></div>
              <button type="button" className="kanji-remove-button" aria-label={`Remove ${character} from ${browsingDeck.name}`} onClick={() => requestKanjiRemoval(browsingDeck, character)}>Remove</button>
            </article>
          })}
        </div> : <div className="kanji-empty kanji-deck-empty">This deck is empty. Browse the library and add a kanji to get started.</div>}
      </KanjiModal>}

      {kanjiPendingDelete && library.decks.find((deck) => deck.id === kanjiPendingDelete.deckId) && <KanjiModal
        title={`Remove ${kanjiPendingDelete.character} from this deck?`}
        subtitle="This only removes the character from this deck. It remains in the kanji library."
        onClose={() => setKanjiPendingDelete(null)}
        confirmation
        className="kanji-delete-modal"
      >
        <div className="kanji-modal-actions"><button type="button" className="kanji-quiet-button" onClick={() => setKanjiPendingDelete(null)}>Keep kanji</button><button type="button" className="kanji-delete-button" onClick={confirmKanjiRemoval}>Remove from deck</button></div>
      </KanjiModal>}

      {entries.length > 0 && !loadError && isStudying && currentStudyEntry && <section className="kanji-study-session">
        <button type="button" className="kanji-quiet-button kanji-back-link" onClick={closeStudy}>← Back to kanji library</button>
        <div className="kanji-study-heading"><div className="kanji-eyebrow">KANJI STUDY · {studyDeckLabel}</div><h2>Practice from memory<span>.</span></h2><p>Recall the meaning and readings, then write the character before checking the guide.</p></div>
        <div className="kanji-study-card">
          <div className="kanji-study-progress"><span>{studyIndex + 1} / {studyEntries.length}</span><span>{studyDeckLabel}</span></div>
          <div className="kanji-study-prompt"><span>{currentStudyEntry.kanji}</span><div><h3>{currentStudyEntry.meanings.join(' · ') || 'Meaning not listed'}</h3><p>On’yomi: {currentStudyEntry.on_readings.join('、') || '—'} · Kun’yomi: {currentStudyEntry.kun_readings.join('、') || '—'}</p></div></div>
          <WritingPad key={currentStudyEntry.kanji} entry={currentStudyEntry} />
          <KanjiWordExamples key={`usage-${currentStudyEntry.kanji}`} kanji={currentStudyEntry.kanji} />
          <div className="kanji-study-actions"><button type="button" className="kanji-quiet-button" disabled={studyIndex === 0} onClick={() => setStudyIndex((index) => index - 1)}>Previous</button><button type="button" className="kanji-primary-button" onClick={() => studyIndex + 1 === studyEntries.length ? closeStudy() : setStudyIndex((index) => index + 1)}>{studyIndex + 1 === studyEntries.length ? 'Finish session' : 'Next kanji →'}</button></div>
        </div>
      </section>}

      {notice && <div className="kanji-toast" role="status">{notice}<button type="button" aria-label="Dismiss message" onClick={() => setNotice('')}>×</button></div>}
    </section>
  )
}
