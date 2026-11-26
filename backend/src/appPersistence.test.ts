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

test('deleting persisted records removes their Drive assets before deleting folder metadata', async () => {
  const provider = new MemoryStorageProvider()
  const driveFolderId = await provider.files.createFolder('Personal', 'USR-1')
  let files = [{
    id: 'file-1',
    name: 'image.png',
    ownerId: 'USR-1',
    driveFolderId,
    content: 'data:image/png;base64,aGVsbG8=',
  }]
  let folders = [{
    id: 'folder-1',
    name: 'Personal',
    ownerId: 'USR-1',
    driveFolderId,
  }]
  let folderCleanupObserved = false
  let storedAssetId = ''
  const persistence = new AppPersistence([
    {
      name: 'files',
      read: () => structuredClone(files),
      replace: (values) => { files = structuredClone(values) as typeof files },
    },
    {
      name: 'folders',
      read: () => structuredClone(folders),
      replace: (values) => { folders = structuredClone(values) as typeof folders },
      onDelete: async () => {
        assert.ok(storedAssetId)
        await assert.rejects(provider.files.download(storedAssetId), /was not found/)
        folderCleanupObserved = true
        await provider.files.removeFolder(driveFolderId)
      },
    },
  ], (name) => provider.repository(name), provider.files)

  assert.equal(await persistence.load(), false)
  await persistence.flush()
  const stored = await provider.repository<{ id: string; content: { $drive: string } }>('files').getById('file-1')
  assert.ok(stored)
  storedAssetId = stored.content.$drive
  files = []
  folders = []
  await persistence.flush()

  await assert.rejects(provider.files.download(stored.content.$drive), /was not found/)
  assert.equal(folderCleanupObserved, true)
  assert.equal(await provider.repository('files').getById('file-1'), null)
  assert.equal(await provider.repository('folders').getById('folder-1'), null)
})

test('refreshing a collection picks up state written by another persistence instance', async () => {
  const provider = new MemoryStorageProvider()
  let firstFolders = [{ id: 'folder-1', deleted: false }]
  const first = new AppPersistence([{
    name: 'folders',
    read: () => structuredClone(firstFolders),
    replace: (values) => { firstFolders = structuredClone(values) as typeof firstFolders },
  }], (name) => provider.repository(name), provider.files)
  await first.flush()

  let secondFolders: typeof firstFolders = []
  const second = new AppPersistence([{
    name: 'folders',
    read: () => structuredClone(secondFolders),
    replace: (values) => { secondFolders = structuredClone(values) as typeof secondFolders },
  }], (name) => provider.repository(name), provider.files)
  assert.equal(await second.load(), true)

  firstFolders[0].deleted = true
  await first.flush()
  await second.refreshCollection('folders', { id: 'folder-1' })

  assert.equal(secondFolders[0].deleted, true)
})
