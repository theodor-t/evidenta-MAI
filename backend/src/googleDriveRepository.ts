export interface StoredFile {
  id: string
  name: string
  ownerId: string
  sectorId: string
  mimeType: string
  size: number
}

export interface GoogleDriveStorage {
  upload(file: StoredFile, stream: unknown): Promise<StoredFile>
  download(fileId: string, userId: string): Promise<unknown>
  remove(fileId: string): Promise<boolean>
}
