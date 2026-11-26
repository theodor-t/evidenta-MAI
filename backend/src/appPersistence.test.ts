import assert from 'node:assert/strict'
import { test } from 'node:test'
import { AppPersistence, type StateCollection } from './appPersistence.js'
import { MemoryStorageProvider } from './storageProvider.js'

test('application persistence restores records and keeps data URLs in file storage', async () => {
  const provider = new MemoryStorageProvider()
  let firstValues: Array<{ id: string; title: string; imageData: string }> = [{
    id: 'note-1',
    title: 'Private note',
    imageData: 'data:image/png;base64,aGVsbG8=',
  }]
  const firstCollection: StateCollection = {
    name: 'notes',
    read: () => structuredClone(firstValues),
    replace: (values) => { firstValues = structuredClone(values) as typeof firstValues },
  }
  const first = new AppPersistence([firstCollection], (name) => provider.repository(name), provider.files)
  assert.equal(await first.load(), false)
  await first.flush()

  let restored: Array<{ id: string; title: string; imageData: string }> = []
  const secondCollection: StateCollection = {
    name: 'notes',
    read: () => structuredClone(restored),
    replace: (values) => { restored = structuredClone(values) as typeof restored },
  }
  const second = new AppPersistence([secondCollection], (name) => provider.repository(name), provider.files)
  assert.equal(await second.load(), true)
  assert.deepEqual(restored, firstValues)
})
