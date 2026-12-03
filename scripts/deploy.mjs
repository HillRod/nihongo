import { cp } from 'node:fs/promises'
import path from 'node:path'
import ghPages from 'gh-pages'

const distPath = path.resolve('dist')

await ghPages.publish(distPath, {
  add: true,
  async beforeAdd(git) {
    await git.rm('.')
    await cp(distPath, git.cwd, { recursive: true, force: true })
  },
})
