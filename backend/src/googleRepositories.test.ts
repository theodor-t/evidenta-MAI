import assert from 'node:assert/strict'
import { generateKeyPairSync } from 'node:crypto'
import { test } from 'node:test'
import { GoogleServiceAccountClient, type GoogleApiClient } from './googleApi.js'
import { GoogleDriveRepository, MAX_STORED_FILE_SIZE } from './googleDriveRepository.js'
import { GoogleSheetsRepository } from './googleSheetsRepository.js'
import { createStorageProviderFromEnvironment } from './storageProvider.js'

function jsonResponse(value: unknown, init: ResponseInit = {}): Response {
  return new Response(JSON.stringify(value), {
    ...init,
    headers: { 'Content-Type': 'application/json', ...init.headers },
  })
}

test('Google Sheets repository replays create, update, and delete events', async () => {
  const rows: unknown[][] = [['collection', 'id', 'operation', 'payload', 'updatedAt']]
  const client: GoogleApiClient = {
    request: async (input, init = {}) => {
      const url = String(input)
      if (url.includes('?fields=sheets.properties')) {
        return jsonResponse({ sheets: [{ properties: { title: 'AppData' } }] })
      }
      if (url.includes('/values/') && url.includes('A1%3AE1')) {
        return jsonResponse({ values: [rows[0]] })
      }
      if (url.includes(':append')) {
        const body = JSON.parse(String(init.body)) as { values: unknown[][] }
        rows.push(...body.values)
        return jsonResponse({ updates: { updatedRows: 1 } })
      }
      if (url.includes('/values/')) return jsonResponse({ values: rows })
      throw new Error(`Unexpected request: ${url}`)
    },
  }
  const repository = new GoogleSheetsRepository<{ id: string; name: string; role: string }>(
    'spreadsheet-id',
    'users',
    client,
  )

  const created = await repository.create({ id: 'USR-1', name: 'Ana', role: 'ADMIN' })
  assert.equal(created.name, 'Ana')
  assert.deepEqual(await repository.list({ role: 'ADMIN' }), [created])

  const updated = await repository.update('USR-1', { name: 'Ana Rusu' })
  assert.equal(updated?.name, 'Ana Rusu')
  assert.equal((await repository.getById('USR-1'))?.name, 'Ana Rusu')

  assert.equal(await repository.delete('USR-1'), true)
  assert.equal(await repository.getById('USR-1'), null)
  assert.equal(await repository.delete('USR-1'), false)
})

test('parallel collection reads share one Google Sheets API read', async () => {
  let dataReads = 0
  const client: GoogleApiClient = {
    request: async (input) => {
      const url = String(input)
      if (url.includes('?fields=sheets.properties')) {
        return jsonResponse({ sheets: [{ properties: { title: 'AppData' } }] })
      }
      if (url.includes('A1%3AE1')) {
        return jsonResponse({ values: [['collection', 'id', 'operation', 'payload', 'updatedAt']] })
      }
      if (url.includes('/values/')) {
        dataReads += 1
        return jsonResponse({ values: [['collection', 'id', 'operation', 'payload', 'updatedAt']] })
      }
      throw new Error(`Unexpected request: ${url}`)
    },
  }
  const users = new GoogleSheetsRepository<{ id: string }>('shared-read-test', 'users', client)
  const notes = new GoogleSheetsRepository<{ id: string }>('shared-read-test', 'notes', client)
  await Promise.all([users.list(), notes.list()])
  assert.equal(dataReads, 1)
})

test('Google Drive repository uploads, downloads, and removes file content', async () => {
  let uploadedBytes = new Uint8Array()
  const client: GoogleApiClient = {
    request: async (input, init = {}) => {
      const url = String(input)
      if (url.includes('/upload/drive/v3/files?')) {
        return new Response(null, { status: 200, headers: { Location: 'https://upload.test/session' } })
      }
      if (url === 'https://upload.test/session' && init.method === 'PUT') {
        uploadedBytes = new Uint8Array(init.body as Uint8Array)
        return jsonResponse({ id: 'drive-file-1' })
      }
      if (url.includes('/upload/drive/v3/files/drive-file-1?uploadType=media') && init.method === 'PATCH') {
        uploadedBytes = new Uint8Array(init.body as Uint8Array)
        return jsonResponse({ id: 'drive-file-1' })
      }
      if (url.includes('/drive/v3/files/drive-file-1?alt=media')) {
        return new Response(uploadedBytes)
      }
      if (url.includes('/drive/v3/files/drive-file-1?') && init.method === 'DELETE') {
        return new Response(null, { status: 204 })
      }
      throw new Error(`Unexpected request: ${url}`)
    },
  }
  const storage = new GoogleDriveRepository('folder-id', client)
  const content = new Uint8Array([0, 1, 2, 255])
  const uploaded = await storage.upload({
    id: 'FILE-1',
    name: 'document.pdf',
    ownerId: 'USR-1',
    sectorId: 'sector-1',
    mimeType: 'application/pdf',
    size: content.byteLength,
  }, content)

  assert.equal(uploaded.storageId, 'drive-file-1')
  assert.deepEqual(await storage.download('drive-file-1'), content)
  const replacement = new Uint8Array([9, 8, 7])
  assert.equal((await storage.replace('drive-file-1', { ...uploaded, size: replacement.byteLength }, replacement)).storageId, 'drive-file-1')
  assert.deepEqual(await storage.download('drive-file-1'), replacement)
  assert.equal(await storage.remove('drive-file-1'), true)
})

test('Google Drive repository rejects files over the configured size limit', async () => {
  const storage = new GoogleDriveRepository('folder-id', {
    request: async () => { throw new Error('No request should be made') },
  })
  await assert.rejects(
    storage.upload({
      id: 'FILE-1',
      name: 'large.bin',
      ownerId: 'USR-1',
      sectorId: 'sector-1',
      mimeType: 'application/octet-stream',
      size: MAX_STORED_FILE_SIZE + 1,
    }, new Uint8Array()),
    /100 MB size limit/,
  )
})

test('service-account client caches access tokens and applies authorization', async () => {
  const { privateKey } = generateKeyPairSync('rsa', {
    modulusLength: 2048,
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    publicKeyEncoding: { type: 'spki', format: 'pem' },
  })
  let tokenRequests = 0
  const fetcher: typeof fetch = async (input, init = {}) => {
    if (String(input) === 'https://oauth.test/token') {
      tokenRequests += 1
      assert.equal(init.method, 'POST')
      return jsonResponse({ access_token: 'test-token', expires_in: 3600 })
    }
    assert.equal(new Headers(init.headers).get('Authorization'), 'Bearer test-token')
    return new Response('ok')
  }
  const client = new GoogleServiceAccountClient({
    clientEmail: 'test@example.invalid',
    privateKey,
    tokenUri: 'https://oauth.test/token',
  }, fetcher)

  assert.equal(await (await client.request('https://api.test/one')).text(), 'ok')
  assert.equal(await (await client.request('https://api.test/two')).text(), 'ok')
  assert.equal(tokenRequests, 1)
})

test('memory storage provider keeps isolated repository copies and file bytes', async () => {
  const provider = createStorageProviderFromEnvironment({ STORAGE_PROVIDER: 'memory' })
  const repository = provider.repository<{ id: string; name: string }>('records')
  const record = { id: 'AS-1', name: 'Popescu' }
  await repository.create(record)
  record.name = 'Changed outside repository'
  assert.equal((await repository.getById('AS-1'))?.name, 'Popescu')

  const content = new Uint8Array([5, 6, 7])
  const file = await provider.files.upload({
    id: 'FILE-1',
    name: 'test.bin',
    ownerId: 'USR-1',
    sectorId: 'sector-1',
    mimeType: 'application/octet-stream',
    size: content.byteLength,
  }, content)
  assert.deepEqual(await provider.files.download(file.storageId || ''), content)
})
