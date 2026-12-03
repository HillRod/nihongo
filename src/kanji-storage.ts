export type KanjiDeck = {
  id: string
  name: string
  description: string
  kanji: string[]
}

export type KanjiLibraryData = {
  decks: KanjiDeck[]
}

const DATABASE_NAME = 'nihongo-kanji'
const STORE_NAME = 'library'
const STATE_KEY = 'main'

function isKanjiLibraryData(value: unknown): value is KanjiLibraryData {
  if (typeof value !== 'object' || value === null || !('decks' in value) || !Array.isArray(value.decks)) return false
  return value.decks.every((deck: unknown) => {
    if (typeof deck !== 'object' || deck === null) return false
    const candidate = deck as Record<string, unknown>
    return (
      typeof candidate.id === 'string' &&
      typeof candidate.name === 'string' &&
      typeof candidate.description === 'string' &&
      Array.isArray(candidate.kanji) &&
      candidate.kanji.every((character: unknown) => typeof character === 'string')
    )
  })
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, 1)
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE_NAME)) request.result.createObjectStore(STORE_NAME)
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(new Error(`Could not open your kanji library: ${request.error?.message ?? 'unknown error'}`))
    request.onblocked = () => reject(new Error('Your kanji library is blocked by another open tab. Close other Nihongo tabs and try again.'))
  })
}

export async function loadKanjiLibrary(): Promise<KanjiLibraryData> {
  const database = await openDatabase()
  try {
    const saved = await new Promise<unknown>((resolve, reject) => {
      const request = database.transaction(STORE_NAME, 'readonly').objectStore(STORE_NAME).get(STATE_KEY)
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(new Error(`Could not read your kanji library: ${request.error?.message ?? 'unknown error'}`))
    })
    if (saved === undefined) return { decks: [] }
    if (!isKanjiLibraryData(saved)) throw new Error('Your kanji library contains data in an unsupported format.')
    return saved
  } finally {
    database.close()
  }
}

export async function saveKanjiLibrary(data: KanjiLibraryData): Promise<void> {
  const database = await openDatabase()
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, 'readwrite')
      transaction.objectStore(STORE_NAME).put(data, STATE_KEY)
      transaction.oncomplete = () => resolve()
      transaction.onerror = () => reject(new Error(`Could not save your kanji library: ${transaction.error?.message ?? 'unknown error'}`))
      transaction.onabort = () => reject(new Error(`Saving your kanji library was interrupted: ${transaction.error?.message ?? 'unknown error'}`))
    })
  } finally {
    database.close()
  }
}
