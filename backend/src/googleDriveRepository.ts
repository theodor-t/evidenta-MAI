import { googleApiError, type GoogleApiClient } from './googleApi.js'

export interface StoredFile {
  id: string
  storageId?: string
  parentFolderId?: string
  name: string
  ownerId: string
  sectorId: string
  mimeType: string
  size: number
}

export interface GoogleDriveStorage {
  upload(file: StoredFile, content: Uint8Array): Promise<StoredFile>
  replace(fileId: string, file: StoredFile, content: Uint8Array): Promise<StoredFile>
  download(fileId: string): Promise<Uint8Array>
  remove(fileId: string): Promise<boolean>
  createFolder(name: string, ownerId: string): Promise<string>
  removeFolder(folderId: string): Promise<boolean>
  move(fileId: string, parentFolderId?: string): Promise<void>
}

export const MAX_STORED_FILE_SIZE = 100 * 1024 * 1024

export class GoogleDriveRepository implements GoogleDriveStorage {
  private folderIdPromise?: Promise<string>

  constructor(
    private readonly folderId: string | undefined,
    private readonly client: GoogleApiClient,
    private readonly createFolderIfMissing = false,
  ) {
    if (!folderId?.trim() && !createFolderIfMissing) throw new Error('Google Drive folder ID is required')
  }

  async upload(file: StoredFile, content: Uint8Array): Promise<StoredFile> {
    if (!file.name.trim() || !file.mimeType.trim()) {
      throw new Error('File name and MIME type are required')
    }
    if (file.size > MAX_STORED_FILE_SIZE) throw new Error('File exceeds the 100 MB size limit')
    if (content.byteLength !== file.size) throw new Error('File size does not match uploaded content')

    const startResponse = await this.client.request(
      'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,name,mimeType,size&supportsAllDrives=true',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json; charset=UTF-8',
          'X-Upload-Content-Type': file.mimeType,
          'X-Upload-Content-Length': String(file.size),
        },
        body: JSON.stringify({
          name: file.name,
          mimeType: file.mimeType,
          parents: [file.parentFolderId || await this.getFolderId()],
          appProperties: { applicationFileId: file.id, ownerId: file.ownerId, sectorId: file.sectorId },
        }),
      },
    )
    if (!startResponse.ok) throw await googleApiError(startResponse, 'Google Drive upload session creation')

    const uploadUrl = startResponse.headers.get('Location')
    if (!uploadUrl) throw new Error('Google Drive did not return a resumable upload URL')

    const uploadContent = new Uint8Array(new ArrayBuffer(content.byteLength))
    uploadContent.set(content)
    const uploadResponse = await this.client.request(uploadUrl, {
      method: 'PUT',
      headers: {
        'Content-Type': file.mimeType,
        'Content-Length': String(file.size),
      },
      body: uploadContent,
    })
    if (!uploadResponse.ok) throw await googleApiError(uploadResponse, 'Google Drive file upload')

    const uploaded = await uploadResponse.json() as { id?: string }
    if (!uploaded.id) throw new Error('Google Drive upload response did not contain a file ID')
    return { ...file, storageId: uploaded.id }
  }

  async download(fileId: string): Promise<Uint8Array> {
    if (!fileId.trim()) throw new Error('Google Drive file ID is required')
    const response = await this.client.request(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`,
    )
    if (!response.ok) throw await googleApiError(response, 'Google Drive file download')
    return new Uint8Array(await response.arrayBuffer())
  }

  async replace(fileId: string, file: StoredFile, content: Uint8Array): Promise<StoredFile> {
    if (!fileId.trim() || !file.name.trim() || !file.mimeType.trim()) {
      throw new Error('File ID, name, and MIME type are required')
    }
    if (file.size > MAX_STORED_FILE_SIZE) throw new Error('File exceeds the 100 MB size limit')
    if (content.byteLength !== file.size) throw new Error('File size does not match uploaded content')

    const response = await this.client.request(
      `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(fileId)}?uploadType=media&supportsAllDrives=true`,
      {
        method: 'PATCH',
        headers: {
          'Content-Type': file.mimeType,
          'Content-Length': String(file.size),
        },
        body: new Uint8Array(content),
      },
    )
    if (!response.ok) throw await googleApiError(response, 'Google Drive file update')
    return { ...file, storageId: fileId }
  }

  async remove(fileId: string): Promise<boolean> {
    if (!fileId.trim()) throw new Error('Google Drive file ID is required')
    const response = await this.client.request(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?supportsAllDrives=true`,
      { method: 'DELETE' },
    )
    if (response.status === 404) return false
    if (!response.ok) throw await googleApiError(response, 'Google Drive file deletion')
    return true
  }

  async createFolder(name: string, ownerId: string): Promise<string> {
    if (!name.trim() || !ownerId.trim()) throw new Error('Folder name and owner ID are required')
    const parentId = await this.getFolderId()
    const escapedName = name.trim().replace(/\\/g, '\\\\').replace(/'/g, "\\'")
    const query = new URLSearchParams({
      q: `name='${escapedName}' and appProperties has { key='evidentaMaiFolderOwnerId' and value='${ownerId}' } and mimeType='application/vnd.google-apps.folder' and '${parentId}' in parents and trashed=false`,
      fields: 'files(id)',
      spaces: 'drive',
      pageSize: '10',
    })
    const listResponse = await this.client.request(`https://www.googleapis.com/drive/v3/files?${query}`)
    if (!listResponse.ok) throw await googleApiError(listResponse, 'Google Drive folder lookup')
    const listed = await listResponse.json() as { files?: Array<{ id?: string }> }
    const existingId = listed.files?.find((folder) => typeof folder.id === 'string')?.id
    if (existingId) return existingId

    const response = await this.client.request(
      'https://www.googleapis.com/drive/v3/files?fields=id&supportsAllDrives=true',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json; charset=UTF-8' },
        body: JSON.stringify({
          name: name.trim(),
          mimeType: 'application/vnd.google-apps.folder',
          parents: [parentId],
          appProperties: { evidentaMaiFolderOwnerId: ownerId },
        }),
      },
    )
    if (!response.ok) throw await googleApiError(response, 'Google Drive folder creation')
    const created = await response.json() as { id?: string }
    if (!created.id) throw new Error('Google Drive folder creation response did not contain a folder ID')
    return created.id
  }

  async removeFolder(folderId: string): Promise<boolean> {
    if (!folderId.trim()) throw new Error('Google Drive folder ID is required')
    return this.remove(folderId)
  }

  async move(fileId: string, parentFolderId?: string): Promise<void> {
    if (!fileId.trim()) throw new Error('Google Drive file ID is required')
    const targetParentId = parentFolderId?.trim() || await this.getFolderId()
    const metadataResponse = await this.client.request(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?fields=parents&supportsAllDrives=true`,
    )
    if (!metadataResponse.ok) throw await googleApiError(metadataResponse, 'Google Drive file lookup')
    const metadata = await metadataResponse.json() as { parents?: string[] }
    const currentParents = metadata.parents || []
    const parentsToRemove = currentParents.filter((parentId) => parentId !== targetParentId)
    if (currentParents.length === 1 && currentParents[0] === targetParentId) return

    const query = new URLSearchParams({
      addParents: targetParentId,
      fields: 'id,parents',
      supportsAllDrives: 'true',
    })
    if (parentsToRemove.length > 0) query.set('removeParents', parentsToRemove.join(','))
    const response = await this.client.request(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?${query}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json; charset=UTF-8' },
        body: '{}',
      },
    )
    if (!response.ok) throw await googleApiError(response, 'Google Drive file move')
  }

  private async getFolderId(): Promise<string> {
    if (this.folderId?.trim()) return this.folderId
    if (!this.createFolderIfMissing) throw new Error('Google Drive folder ID is required')
    if (!this.folderIdPromise) this.folderIdPromise = this.findOrCreateFolder()
    try {
      return await this.folderIdPromise
    } catch (error) {
      this.folderIdPromise = undefined
      throw error
    }
  }

  private async findOrCreateFolder(): Promise<string> {
    const query = new URLSearchParams({
      q: "appProperties has { key='evidentaMaiStorage' and value='v1' } and mimeType='application/vnd.google-apps.folder' and trashed=false",
      fields: 'files(id)',
      spaces: 'drive',
      pageSize: '10',
      orderBy: 'createdTime',
    })
    const listResponse = await this.client.request(`https://www.googleapis.com/drive/v3/files?${query}`)
    if (!listResponse.ok) throw await googleApiError(listResponse, 'Google Drive app-folder lookup')
    const listed = await listResponse.json() as { files?: Array<{ id?: string }> }
    const existingId = listed.files?.find((folder) => typeof folder.id === 'string')?.id
    if (existingId) return existingId

    const createResponse = await this.client.request(
      'https://www.googleapis.com/drive/v3/files?fields=id&supportsAllDrives=true',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json; charset=UTF-8' },
        body: JSON.stringify({
          name: 'Evidenta MAI',
          mimeType: 'application/vnd.google-apps.folder',
          appProperties: { evidentaMaiStorage: 'v1' },
        }),
      },
    )
    if (!createResponse.ok) throw await googleApiError(createResponse, 'Google Drive app-folder creation')
    const created = await createResponse.json() as { id?: string }
    if (!created.id) throw new Error('Google Drive folder creation response did not contain a folder ID')
    return created.id
  }
}
