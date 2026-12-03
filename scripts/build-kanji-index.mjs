import { unzipSync } from 'fflate'
import { mkdir, readFile, writeFile } from 'node:fs/promises'

const sourcePath = 'data/kanji/kanjiapi_full.json.zip'
const indexPath = 'public/kanji/kanjis.json'
const wordIndexDirectory = 'public/kanji/words'
const wordShardCount = 32
const examplesPerKanji = 12
const archive = unzipSync(new Uint8Array(await readFile(sourcePath)))
const sourceEntries = Object.entries(archive)
  .filter(([path, contents]) => path.endsWith('kanjiapi_full.json') && contents.length > 0)
if (sourceEntries.length !== 1) {
  throw new Error(`${sourcePath} must contain exactly one kanjiapi_full.json file.`)
}
const source = JSON.parse(new TextDecoder().decode(sourceEntries[0][1]))

if (
  typeof source !== 'object' ||
  source === null ||
  typeof source.kanjis !== 'object' ||
  source.kanjis === null ||
  typeof source.words !== 'object' ||
  source.words === null
) {
  throw new Error(`${sourcePath} must contain kanjis and words objects.`)
}

await writeFile(indexPath, JSON.stringify(source.kanjis), 'utf8')
console.log(`Wrote ${Object.keys(source.kanjis).length} kanji records to ${indexPath}`)

const wordShards = Array.from({ length: wordShardCount }, () => ({}))

function priorityScore(word) {
  const priorities = new Set(word.variants.flatMap((variant) => variant.priorities ?? []))
  const frequencyRanks = [...priorities]
    .map((priority) => /^nf(\d+)$/u.exec(priority))
    .filter(Boolean)
    .map((match) => Number(match[1]))
  if (frequencyRanks.length) {
    return Math.min(...frequencyRanks) - (priorities.has('ichi1') ? 10 : priorities.has('news1') ? 5 : 0)
  }
  if (priorities.has('ichi1')) return 50
  if (priorities.has('news1') || priorities.has('spec1') || priorities.has('gai1')) return 60
  if (priorities.size) return 80
  return 1000
}

for (const [character, words] of Object.entries(source.words)) {
  if (!Array.isArray(words)) throw new Error(`Words for ${character} must be an array.`)

  const examples = words
    .map((word, index) => ({ word, index }))
    .sort((a, b) => priorityScore(a.word) - priorityScore(b.word) || a.index - b.index)
    .slice(0, examplesPerKanji)
    .map(({ word }) => ({
      written: [...new Set(word.variants.map((variant) => variant.written).filter(Boolean))],
      readings: [...new Set(word.variants.map((variant) => variant.pronounced).filter(Boolean))],
      meanings: [...new Set(word.meanings.flatMap((meaning) => meaning.glosses ?? []).filter(Boolean))],
    }))
    .filter((example) => example.written.length && example.meanings.length)

  if (examples.length) {
    const shard = character.codePointAt(0) % wordShardCount
    wordShards[shard][character] = examples
  }
}

await mkdir(wordIndexDirectory, { recursive: true })
await Promise.all(wordShards.map((shard, index) => {
  const path = `${wordIndexDirectory}/${String(index).padStart(2, '0')}.json`
  return writeFile(path, JSON.stringify(shard), 'utf8')
}))
console.log(`Wrote up to ${examplesPerKanji} common word examples per kanji across ${wordShardCount} shards.`)
