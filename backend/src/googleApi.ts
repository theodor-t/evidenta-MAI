import jwt from 'jsonwebtoken'
import { createPrivateKey } from 'node:crypto'

export interface GoogleApiClient {
  request(input: RequestInfo | URL, init?: RequestInit): Promise<Response>
}

interface GoogleServiceAccountOptions {
  clientEmail: string
  privateKey: string
  tokenUri?: string
  scopes?: string[]
}

interface GoogleAccessTokenResponse {
  access_token?: string
  expires_in?: number
}

interface GoogleOAuthRefreshTokenOptions {
  clientId: string
  clientSecret: string
  refreshToken: string
  tokenUri?: string
}

export async function googleApiError(response: Response, operation: string): Promise<Error> {
  const detail = (await response.text()).slice(0, 500)
  return new Error(`${operation} failed with status ${response.status}${detail ? `: ${detail}` : ''}`)
}

export class GoogleOAuthRefreshTokenClient implements GoogleApiClient {
  private readonly tokenUri: string
  private readonly fetcher: typeof fetch
  private cachedToken?: { value: string; expiresAt: number }
  private tokenPromise?: Promise<string>

  constructor(
    private readonly options: GoogleOAuthRefreshTokenOptions,
    fetcher: typeof fetch = fetch,
  ) {
    if (!options.clientId.trim() || !options.clientSecret.trim() || !options.refreshToken.trim()) {
      throw new Error('Google OAuth client ID, client secret, and refresh token are required')
    }
    this.tokenUri = options.tokenUri || 'https://oauth2.googleapis.com/token'
    this.fetcher = fetcher
  }

  async request(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
    const token = await this.getAccessToken()
    const headers = new Headers(init.headers)
    headers.set('Authorization', `Bearer ${token}`)
    return this.fetcher(input, { ...init, headers })
  }

  private async getAccessToken(): Promise<string> {
    if (this.cachedToken && this.cachedToken.expiresAt > Date.now() + 60_000) {
      return this.cachedToken.value
    }
    if (!this.tokenPromise) this.tokenPromise = this.refreshAccessToken()
    try {
      return await this.tokenPromise
    } finally {
      this.tokenPromise = undefined
    }
  }

  private async refreshAccessToken(): Promise<string> {
    const response = await this.fetcher(this.tokenUri, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: this.options.clientId,
        client_secret: this.options.clientSecret,
        refresh_token: this.options.refreshToken,
        grant_type: 'refresh_token',
      }),
    })
    if (!response.ok) throw await googleApiError(response, 'Google Drive OAuth token refresh')

    const tokenResponse = await response.json() as GoogleAccessTokenResponse
    if (!tokenResponse.access_token || !tokenResponse.expires_in) {
      throw new Error('Google OAuth returned an invalid access token response')
    }
    this.cachedToken = {
      value: tokenResponse.access_token,
      expiresAt: Date.now() + tokenResponse.expires_in * 1000,
    }
    return this.cachedToken.value
  }
}

export class GoogleServiceAccountClient implements GoogleApiClient {
  private readonly clientEmail: string
  private readonly privateKey: string
  private readonly scopes: string[]
  private readonly tokenUri: string
  private readonly fetcher: typeof fetch
  private cachedToken?: { value: string; expiresAt: number }

  constructor(options: GoogleServiceAccountOptions, fetcher: typeof fetch = fetch) {
    if (!options.clientEmail.trim() || !options.privateKey.trim()) {
      throw new Error('Google service-account email and private key are required')
    }

    this.clientEmail = options.clientEmail
    this.scopes = options.scopes || [
      'https://www.googleapis.com/auth/spreadsheets',
      'https://www.googleapis.com/auth/drive',
    ]
    const configuredKey = options.privateKey.trim().replace(/^(['"])([\s\S]*)\1$/, '$2')
    this.privateKey = configuredKey.replace(/\\n/g, '\n')
    try {
      createPrivateKey(this.privateKey)
    } catch {
      throw new Error('GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY must be the valid private_key PEM value from the service-account JSON')
    }
    this.tokenUri = options.tokenUri || 'https://oauth2.googleapis.com/token'
    this.fetcher = fetcher
  }

  async request(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
    const token = await this.getAccessToken()
    const headers = new Headers(init.headers)
    headers.set('Authorization', `Bearer ${token}`)
    return this.fetcher(input, { ...init, headers })
  }

  private async getAccessToken(): Promise<string> {
    if (this.cachedToken && this.cachedToken.expiresAt > Date.now() + 60_000) {
      return this.cachedToken.value
    }

    const now = Math.floor(Date.now() / 1000)
    const assertion = jwt.sign({
      iss: this.clientEmail,
      scope: this.scopes.join(' '),
      aud: this.tokenUri,
      iat: now,
      exp: now + 3600,
    }, this.privateKey, { algorithm: 'RS256' })

    const response = await this.fetcher(this.tokenUri, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion,
      }),
    })

    if (!response.ok) throw await googleApiError(response, 'Google OAuth token request')

    const tokenResponse = await response.json() as GoogleAccessTokenResponse
    if (!tokenResponse.access_token || !tokenResponse.expires_in) {
      throw new Error('Google OAuth returned an invalid access token response')
    }

    this.cachedToken = {
      value: tokenResponse.access_token,
      expiresAt: Date.now() + tokenResponse.expires_in * 1000,
    }
    return this.cachedToken.value
  }
}
