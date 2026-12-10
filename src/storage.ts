import type { AppData, Deck, Flashcard } from './types'

const DATABASE_NAME = 'nihongo-local'
const DATABASE_VERSION = 1
const STORE_NAME = 'app-state'
const STATE_KEY = 'main'
const LEGACY_STORAGE_KEY = 'nihongo-study-data-v1'

export async function requestPersistentStorage(): Promise<boolean | null> {
  if (!navigator.storage || typeof navigator.storage.persist !== 'function') return null
  return navigator.storage.persist()
}

function isFlashcard(value: unknown): value is Flashcard {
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
}

function isDeck(value: unknown): value is Deck {
  if (typeof value !== 'object' || value === null) return false
  const deck = value as Record<string, unknown>
  return (
    typeof deck.id === 'string' &&
    typeof deck.name === 'string' &&
    typeof deck.description === 'string' &&
    typeof deck.color === 'string' &&
    Array.isArray(deck.cards) &&
    deck.cards.every(isFlashcard)
  )
}

function isAppData(value: unknown): value is AppData {
  if (typeof value !== 'object' || value === null) return false
  const data = value as Record<string, unknown>
  return (
    Array.isArray(data.decks) &&
    data.decks.every(isDeck) &&
    typeof data.studiedToday === 'number' &&
    typeof data.lastStudyDate === 'string' &&
    (data.studyDates === undefined || (Array.isArray(data.studyDates) && data.studyDates.every((date) => typeof date === 'string')))
  )
}

function normalizeData(data: AppData): AppData {
  return { ...data, studyDates: data.studyDates ?? [] }
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION)
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE_NAME)) {
        request.result.createObjectStore(STORE_NAME)
      }
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(new Error(`Could not open the local study database: ${request.error?.message ?? 'unknown error'}`))
    request.onblocked = () => reject(new Error('The local study database is blocked by another open tab. Close other Nihongo tabs and try again.'))
  })
}

function readState(database: IDBDatabase): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const request = database.transaction(STORE_NAME, 'readonly').objectStore(STORE_NAME).get(STATE_KEY)
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(new Error(`Could not read the local study database: ${request.error?.message ?? 'unknown error'}`))
  })
}

function writeState(database: IDBDatabase, data: AppData): Promise<void> {
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, 'readwrite')
    transaction.objectStore(STORE_NAME).put(data, STATE_KEY)
    transaction.oncomplete = () => resolve()
    transaction.onerror = () => reject(new Error(`Could not save your study data: ${transaction.error?.message ?? 'unknown error'}`))
    transaction.onabort = () => reject(new Error(`Saving your study data was interrupted: ${transaction.error?.message ?? 'unknown error'}`))
  })
}

function readLegacyData(): AppData | null {
  const saved = localStorage.getItem(LEGACY_STORAGE_KEY)
  if (!saved) return null

  let parsed: unknown
  try {
    parsed = JSON.parse(saved)
  } catch {
    throw new Error('Your previous browser data is not valid JSON. It was left unchanged; export or repair it before retrying.')
  }
  if (!isAppData(parsed)) {
    throw new Error('Your previous browser data has an unsupported format. It was left unchanged.')
  }
  return normalizeData(parsed)
}

export async function loadStoredData(defaultData: AppData): Promise<AppData> {
  const database = await openDatabase()
  try {
    const saved = await readState(database)
    if (saved !== undefined) {
      if (!isAppData(saved)) throw new Error('The local study database contains data in an unsupported format.')
      return normalizeData(saved)
    }

    const legacyData = readLegacyData()
    const data = legacyData ?? defaultData
    await writeState(database, data)
    if (legacyData) localStorage.removeItem(LEGACY_STORAGE_KEY)
    return data
  } finally {
    database.close()
  }
}

export async function saveStoredData(data: AppData): Promise<void> {
  const database = await openDatabase()
  try {
    await writeState(database, data)
  } finally {
    database.close()
  }
}
