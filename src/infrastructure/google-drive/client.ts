/**
 * GoogleDriveAdapter — Google Drive backup backend.
 *
 * - OAuth: Google Identity Services token flow (`accounts.google.com/gsi/client`), scope
 *   `.../auth/drive.file`, token kept in memory only (never persisted, revoked on disconnect).
 * - Storage: the user's **private app folder** (`drive.appDataFolder`) via Drive REST
 *   (`https://www.googleapis.com/drive/v3`).
 * - Data still lives local-first: the archive is built (and checksummed) on the device before it
 *   is uploaded here.
 *
 * Everything network-shaped goes through `fetch`, so the adapter stays testable.
 */
import { DriveError, type DriveBackupFile, type DriveBackupPort } from '@/core/repositories';

const GOOGLE_AUTH_SCRIPT_SRC = 'https://accounts.google.com/gsi/client';
const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
const DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3';

interface TokenResponse {
  access_token?: string;
  expires_at?: number;
}

interface TokenClientConfig {
  client_id: string;
  scope: string;
  access_type?: string;
  callback: (response: TokenResponse) => void;
  error_callback?: (error: unknown) => void;
}

interface TokenClient {
  requestAccessToken(): void;
}

interface OAuth2Like {
  initTokenClient(config: TokenClientConfig): TokenClient;
  revoke(token: string, callback?: (error?: unknown) => void): void;
}

interface GoogleOAuthWindow {
  accounts?: { oauth2?: OAuth2Like };
}

declare global {
  interface Window {
    google?: GoogleOAuthWindow;
  }
}

export interface GoogleDriveClientConfig {
  clientId: string;
  fetchImpl?: typeof fetch;
}

interface DriveFileMeta {
  id: string;
  name?: string;
  sizeBytes?: number;
  modifiedTime?: string;
}

export class GoogleDriveClient implements DriveBackupPort {
  private readonly clientId: string;
  private readonly fetchImpl: typeof fetch;
  private tokenValue: string | null = null;
  private tokenExpiresAtMs = 0;
  private scriptPromise: Promise<void> | null = null;

  constructor(config: GoogleDriveClientConfig) {
    this.clientId = config.clientId.trim();
    this.fetchImpl = config.fetchImpl ?? fetch;
  }

  isConfigured(): boolean {
    return this.clientId.length > 0;
  }

  isConnected(): boolean {
    return this.tokenValue !== null;
  }

  async connect(): Promise<void> {
    if (this.clientId.length === 0) throw new DriveError('generic');
    await this.requestAccessToken();
    this.tokenExpiresAtMs = Date.now() + 60 * 60 * 1000;
  }

  async disconnect(): Promise<void> {
    const token = this.tokenValue;
    this.tokenValue = null;
    this.tokenExpiresAtMs = 0;
    const oauth2 = typeof window === 'undefined' ? undefined : window.google?.accounts?.oauth2;
    oauth2?.revoke(token ?? '', () => undefined);
  }

  async listBackups(): Promise<DriveBackupFile[]> {
    const token = await this.ensureToken();
    const data = await this.driveRequest<{ files?: DriveFileMeta[] }>(
      token,
      `/files?spaces=appDataFolder&fields=id,name,sizeBytes,modifiedTime&pageSize=10&orderBy=modifiedTime%20desc`,
    );
    const files: DriveBackupFile[] = [];
    for (const file of data.files ?? []) {
      if (!file.id) continue;
      files.push({
        id: file.id,
        name: file.name ?? '',
        sizeBytes: file.sizeBytes ?? 0,
        modifiedTime: file.modifiedTime ?? '',
      });
    }
    return files;
  }

  async uploadBackup(bytes: Uint8Array, filename: string): Promise<DriveBackupFile> {
    const token = await this.ensureToken();
    const metadata = await this.driveRequest<{ id: string }>(token, '/files?fields=id', {
      method: 'POST',
      body: JSON.stringify({ name: filename, parents: ['appDataFolder'] }),
    });
    if (!metadata.id) throw new DriveError('generic');
    const payload: Uint8Array<ArrayBuffer> = new Uint8Array(bytes);
    await this.driveRequest<{ id: string }>(
      token,
      `/upload/drive/v3/files/${encodeURIComponent(metadata.id)}?uploadType=media`,
      {
        method: 'POST',
        body: payload.buffer,
        headers: { 'Content-Type': 'application/octet-stream' },
      },
    );
    return {
      id: metadata.id,
      name: filename,
      sizeBytes: bytes.byteLength,
      modifiedTime: new Date().toISOString(),
    };
  }

  async downloadBackup(fileId: string): Promise<{ file: DriveBackupFile; bytes: Uint8Array }> {
    const token = await this.ensureToken();
    const meta = await this.driveRequest<DriveFileMeta>(
      token,
      `/files/${encodeURIComponent(fileId)}?fields=id,name,sizeBytes,modifiedTime`,
    );
    const response = await this.fetchImpl(
      `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?alt=media`,
      { headers: { Authorization: `Bearer ${token}` } },
    );
    if (!response.ok) throw new DriveError(await driveErrorCodeFromResponse(response));
    const bytes = new Uint8Array(await response.arrayBuffer());
    const file: DriveBackupFile = {
      id: meta.id,
      name: meta.name ?? '',
      sizeBytes: meta.sizeBytes ?? bytes.byteLength,
      modifiedTime: meta.modifiedTime ?? '',
    };
    return { file, bytes };
  }

  async deleteBackup(fileId: string): Promise<void> {
    const token = await this.ensureToken();
    let response: Response;
    try {
      response = await this.fetchImpl(`${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
    } catch {
      throw new DriveError('offline');
    }
    if (!response.ok && response.status !== 204)
      throw new DriveError(await driveErrorCodeFromResponse(response));
  }

  private async ensureToken(): Promise<string> {
    if (this.tokenValue && this.tokenExpiresAtMs > Date.now() + 30_000) return this.tokenValue;
    await this.connect();
    const token = this.tokenValue;
    if (!token) throw new DriveError('expired');
    return token;
  }

  private loadScript(): Promise<void> {
    if (typeof window === 'undefined') return Promise.reject(new DriveError('offline'));
    if (this.scriptPromise) return this.scriptPromise;
    this.scriptPromise = new Promise<void>((resolve, reject) => {
      if (window.google?.accounts?.oauth2) {
        resolve();
        return;
      }
      const existing = document.querySelector<HTMLScriptElement>(
        `script[src="${GOOGLE_AUTH_SCRIPT_SRC}"]`,
      );
      const script = existing ?? document.createElement('script');
      script.src = GOOGLE_AUTH_SCRIPT_SRC;
      script.async = true;
      script.defer = true;
      let settled = false;
      const finish = (error?: unknown) => {
        if (settled) return;
        settled = true;
        if (error) reject(error);
        else resolve();
      };
      script.addEventListener('load', () => finish());
      script.addEventListener('error', () => finish(new DriveError('popupBlocked')));
      document.head.appendChild(script);
    });
    return this.scriptPromise;
  }

  private async requestAccessToken(): Promise<string> {
    const oauth2 = typeof window === 'undefined' ? undefined : window.google?.accounts?.oauth2;
    if (!oauth2) throw new DriveError('popupBlocked');
    await this.loadScript();
    const fresh = window.google?.accounts?.oauth2;
    if (!fresh) throw new DriveError('popupBlocked');
    return new Promise<string>((resolve, reject) => {
      let settled = false;
      const settle = (accessToken: string | undefined) => {
        if (settled) return;
        settled = true;
        if (accessToken) resolve(accessToken);
        else reject(new DriveError('denied'));
      };
      const client = fresh.initTokenClient({
        client_id: this.clientId,
        scope: DRIVE_SCOPE,
        access_type: 'offline',
        callback: (response) => {
          const accessToken = response?.access_token;
          if (accessToken) {
            this.tokenValue = accessToken;
            this.tokenExpiresAtMs =
              Date.now() + (response.expires_at ? response.expires_at * 1000 : 60 * 60 * 1000);
            settle(accessToken);
          } else {
            settle(undefined);
          }
        },
        error_callback: () => settle(undefined),
      });
      client.requestAccessToken();
    });
  }

  private async driveRequest<T>(token: string, path: string, init: RequestInit = {}): Promise<T> {
    let response: Response;
    try {
      response = await this.fetchImpl(`${DRIVE_API_BASE}${path}`, {
        ...init,
        headers: { Authorization: `Bearer ${token}`, ...(init.headers ?? {}) },
      });
    } catch {
      throw new DriveError('offline');
    }
    if (!response.ok) throw new DriveError(await driveErrorCodeFromResponse(response));
    const text = await response.text();
    const data: unknown = text ? JSON.parse(text) : {};
    return data as T;
  }
}

async function driveErrorCodeFromResponse(response: Response): Promise<DriveError['code']> {
  switch (response.status) {
    case 401:
      return 'expired';
    case 404:
      return 'notFound';
    case 429:
      return 'rateLimit';
    case 403:
      // `RESOURCE_EXHAUSTED` is quota exhaustion; anything else on 403 is a permission problem.
      return 'quota';
    default:
      return 'generic';
  }
}
