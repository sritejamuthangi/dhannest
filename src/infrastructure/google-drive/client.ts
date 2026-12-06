/**
 * GoogleDriveClient — the only module that talks to Google.
 *
 * - OAuth: Google Identity Services token model. Access tokens live in memory only (never
 *   persisted) and are requested per feature scope: `drive.appdata` for personal backups and sync
 *   (a private app folder), `drive.file` for shared groups (files the user creates or picks).
 * - REST: Drive API v3 over `fetch` (injectable for tests). Errors become stable `DriveError`
 *   codes; responses never reach logs.
 * - Background calls never open a popup: without a valid token they fail with `expired`, and the
 *   UI asks the user to connect (popups need a user gesture).
 */
import { DriveError, type DriveErrorCode } from '@/core/repositories';

export const GIS_SCRIPT_SRC = 'https://accounts.google.com/gsi/client';
/** Google API loader that provides the Picker (live shared groups only). */
export const GAPI_SCRIPT_SRC = 'https://apis.google.com/js/api.js';
export const DRIVE_SCOPES = {
  appData: 'https://www.googleapis.com/auth/drive.appdata',
  file: 'https://www.googleapis.com/auth/drive.file',
} as const;
export type DriveScope = keyof typeof DRIVE_SCOPES;

const API = 'https://www.googleapis.com/drive/v3';
const UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3';
const FILE_FIELDS = 'id,name,size,modifiedTime,appProperties,ownedByMe';
const EXPIRY_MARGIN_MS = 60_000;
const PICKER_LOAD_TIMEOUT_MS = 20_000;

interface TokenResponse {
  access_token?: string;
  expires_in?: number | string;
  scope?: string;
  error?: string;
}

interface TokenClient {
  requestAccessToken(overrides?: { prompt?: string }): void;
}

interface OAuth2Api {
  initTokenClient(config: {
    client_id: string;
    scope: string;
    include_granted_scopes?: boolean;
    callback: (response: TokenResponse) => void;
    error_callback?: (error: { type?: string }) => void;
  }): TokenClient;
  revoke(token: string, done?: () => void): void;
}

/** The few Google Picker members DhanNest uses (https://developers.google.com/drive/picker). */
interface PickerDocsView {
  setMode(mode: unknown): PickerDocsView;
  setMimeTypes(mimeTypes: string): PickerDocsView;
  setIncludeFolders(include: boolean): PickerDocsView;
  setFileIds(fileIds: string): PickerDocsView;
}

interface PickerBuilder {
  addView(view: PickerDocsView): PickerBuilder;
  setOAuthToken(token: string): PickerBuilder;
  setDeveloperKey(key: string): PickerBuilder;
  setAppId(appId: string): PickerBuilder;
  setLocale(locale: string): PickerBuilder;
  setCallback(callback: (data: Record<string, unknown>) => void): PickerBuilder;
  enableFeature(feature: unknown): PickerBuilder;
  build(): { setVisible(visible: boolean): void };
}

interface PickerApi {
  PickerBuilder: new () => PickerBuilder;
  DocsView: new (viewId?: unknown) => PickerDocsView;
  ViewId: { DOCS: unknown };
  DocsViewMode: { LIST: unknown };
  Feature: { NAV_HIDDEN: unknown };
  Action: { PICKED: unknown; CANCEL: unknown };
  Response: { ACTION: string; DOCUMENTS: string };
  Document: { ID: string };
}

interface GapiLoader {
  load(
    api: string,
    options: { callback: () => void; onerror: () => void; timeout: number; ontimeout: () => void },
  ): void;
}

declare global {
  interface Window {
    google?: { accounts?: { oauth2?: OAuth2Api }; picker?: PickerApi };
    gapi?: GapiLoader;
  }
}

export interface DriveFile {
  id: string;
  name: string;
  /** Bytes (Drive reports it as a string; 0 when unknown). */
  size: number;
  modifiedTime: string;
  appProperties: Record<string, string>;
  /** The signed-in account owns the file. */
  ownedByMe: boolean;
}

export interface GoogleDriveClientOptions {
  clientId: string;
  fetchImpl?: typeof fetch;
  now?: () => number;
  /** Loads the Google Identity Services script (overridable in tests). */
  loadScript?: () => Promise<void>;
  /** Loads Google's API loader for the Picker (overridable in tests). */
  loadPickerScript?: () => Promise<void>;
}

interface AccessToken {
  value: string;
  expiresAt: number;
  scopes: Set<string>;
}

interface RawFile {
  id?: unknown;
  name?: unknown;
  size?: unknown;
  modifiedTime?: unknown;
  appProperties?: unknown;
  ownedByMe?: unknown;
}

function toDriveFile(raw: RawFile): DriveFile {
  if (typeof raw.id !== 'string' || !raw.id) throw new DriveError('generic');
  const props: Record<string, string> = {};
  if (raw.appProperties && typeof raw.appProperties === 'object') {
    for (const [key, value] of Object.entries(raw.appProperties)) {
      if (typeof value === 'string') props[key] = value;
    }
  }
  const size = Number(raw.size ?? 0);
  return {
    id: raw.id,
    name: typeof raw.name === 'string' ? raw.name : '',
    size: Number.isFinite(size) && size >= 0 ? size : 0,
    modifiedTime: typeof raw.modifiedTime === 'string' ? raw.modifiedTime : '',
    appProperties: props,
    ownedByMe: raw.ownedByMe !== false,
  };
}

/** Maps a failed Drive response to a stable error code using Google's `reason` field. */
export async function driveErrorCode(response: Response): Promise<DriveErrorCode> {
  if (response.status === 401) return 'expired';
  if (response.status === 404) return 'notFound';
  if (response.status === 429) return 'rateLimit';
  if (response.status === 403) {
    let reason = '';
    try {
      const body = (await response.json()) as {
        error?: { status?: string; errors?: { reason?: string }[] };
      };
      reason = body.error?.errors?.[0]?.reason ?? body.error?.status ?? '';
    } catch {
      /* non-JSON body */
    }
    if (/storageQuotaExceeded|quotaExceeded/i.test(reason)) return 'quota';
    if (/rateLimitExceeded|RESOURCE_EXHAUSTED/i.test(reason)) return 'rateLimit';
    return 'denied';
  }
  return 'generic';
}

function appendScript(src: string): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    if (typeof document === 'undefined') {
      reject(new DriveError('offline'));
      return;
    }
    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    script.addEventListener('load', () => resolve());
    // A blocked or failed script load usually means no network (or an extension blocking Google).
    script.addEventListener('error', () => reject(new DriveError('offline')));
    document.head.appendChild(script);
  });
}

function domScriptLoader(): Promise<void> {
  if (typeof window !== 'undefined' && window.google?.accounts?.oauth2) return Promise.resolve();
  return appendScript(GIS_SCRIPT_SRC);
}

function domPickerScriptLoader(): Promise<void> {
  if (typeof window !== 'undefined' && window.gapi) return Promise.resolve();
  return appendScript(GAPI_SCRIPT_SRC);
}

export class GoogleDriveClient {
  private readonly clientId: string;
  private readonly fetchImpl: typeof fetch;
  private readonly now: () => number;
  private readonly loadScriptImpl: () => Promise<void>;
  private readonly loadPickerScriptImpl: () => Promise<void>;
  private token: AccessToken | null = null;
  private scriptPromise: Promise<void> | null = null;
  private pickerPromise: Promise<PickerApi> | null = null;

  constructor(options: GoogleDriveClientOptions) {
    this.clientId = options.clientId.trim();
    this.fetchImpl = options.fetchImpl ?? ((input, init) => fetch(input, init));
    this.now = options.now ?? Date.now;
    this.loadScriptImpl = options.loadScript ?? domScriptLoader;
    this.loadPickerScriptImpl = options.loadPickerScript ?? domPickerScriptLoader;
  }

  isConfigured(): boolean {
    return this.clientId.length > 0;
  }

  /** True while an unexpired token that covers `scope` is held in memory. */
  hasScope(scope: DriveScope): boolean {
    return (
      this.token !== null &&
      this.token.expiresAt - EXPIRY_MARGIN_MS > this.now() &&
      this.token.scopes.has(DRIVE_SCOPES[scope])
    );
  }

  /** Preloads the Google Identity script so a later click can open the consent popup quickly. */
  prepare(): Promise<void> {
    this.scriptPromise ??= this.loadScriptImpl().catch((error: unknown) => {
      this.scriptPromise = null;
      throw error;
    });
    return this.scriptPromise;
  }

  /**
   * Interactive: opens Google's consent popup (call from a click handler). Previously granted
   * scopes are kept, so adding `file` later does not drop `appData`.
   */
  async authorize(scopes: readonly DriveScope[]): Promise<void> {
    if (!this.isConfigured()) throw new DriveError('generic');
    if (scopes.every((scope) => this.hasScope(scope))) return;
    await this.prepare();
    const oauth2 = typeof window === 'undefined' ? undefined : window.google?.accounts?.oauth2;
    if (!oauth2) throw new DriveError('offline');
    const wanted = new Set<string>(this.token?.scopes ?? []);
    for (const scope of scopes) wanted.add(DRIVE_SCOPES[scope]);
    const response = await new Promise<TokenResponse>((resolve, reject) => {
      const tokenClient = oauth2.initTokenClient({
        client_id: this.clientId,
        scope: [...wanted].join(' '),
        include_granted_scopes: true,
        callback: (result) =>
          result.access_token && !result.error ? resolve(result) : reject(new DriveError('denied')),
        error_callback: (error) =>
          reject(new DriveError(error.type === 'popup_failed_to_open' ? 'popupBlocked' : 'denied')),
      });
      tokenClient.requestAccessToken();
    });
    const granted = new Set((response.scope ?? '').split(/\s+/).filter(Boolean));
    if (!response.access_token || !scopes.every((scope) => granted.has(DRIVE_SCOPES[scope]))) {
      throw new DriveError('denied');
    }
    const lifetime = Number(response.expires_in ?? 3600);
    this.token = {
      value: response.access_token,
      expiresAt: this.now() + (Number.isFinite(lifetime) ? lifetime : 3600) * 1000,
      scopes: granted,
    };
  }

  /** Forgets the token and revokes it with Google (best effort). */
  async revoke(): Promise<void> {
    const value = this.token?.value;
    this.token = null;
    if (value && typeof window !== 'undefined') {
      window.google?.accounts?.oauth2?.revoke(value, () => undefined);
    }
  }

  async listFiles(params: {
    scope: DriveScope;
    spaces?: 'appDataFolder' | 'drive';
    q?: string;
    orderBy?: string;
    pageSize?: number;
  }): Promise<DriveFile[]> {
    const files: DriveFile[] = [];
    let pageToken: string | undefined;
    do {
      const query = new URLSearchParams({
        fields: `nextPageToken,files(${FILE_FIELDS})`,
        pageSize: String(params.pageSize ?? 100),
      });
      if (params.spaces) query.set('spaces', params.spaces);
      if (params.q) query.set('q', params.q);
      if (params.orderBy) query.set('orderBy', params.orderBy);
      if (pageToken) query.set('pageToken', pageToken);
      const body = (await this.json(params.scope, `${API}/files?${query.toString()}`)) as {
        files?: RawFile[];
        nextPageToken?: string;
      };
      for (const raw of body.files ?? []) files.push(toDriveFile(raw));
      pageToken = body.nextPageToken;
    } while (pageToken);
    return files;
  }

  async getFile(id: string, scope: DriveScope): Promise<DriveFile> {
    const url = `${API}/files/${encodeURIComponent(id)}?fields=${encodeURIComponent(FILE_FIELDS)}`;
    return toDriveFile((await this.json(scope, url)) as RawFile);
  }

  async downloadFile(id: string, scope: DriveScope): Promise<Uint8Array> {
    const response = await this.request(scope, `${API}/files/${encodeURIComponent(id)}?alt=media`);
    return new Uint8Array(await response.arrayBuffer());
  }

  /** Creates a file with metadata and content in one multipart upload. */
  async createFile(params: {
    scope: DriveScope;
    name: string;
    parents?: string[];
    appProperties?: Record<string, string>;
    mimeType: string;
    data: Uint8Array;
  }): Promise<DriveFile> {
    const metadata = {
      name: params.name,
      mimeType: params.mimeType,
      ...(params.parents ? { parents: params.parents } : {}),
      ...(params.appProperties ? { appProperties: params.appProperties } : {}),
    };
    const boundary = `dhannest-${crypto.randomUUID()}`;
    const body = new Blob([
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n`,
      JSON.stringify(metadata),
      `\r\n--${boundary}\r\nContent-Type: ${params.mimeType}\r\n\r\n`,
      new Uint8Array(params.data),
      `\r\n--${boundary}--`,
    ]);
    const url = `${UPLOAD_API}/files?uploadType=multipart&fields=${encodeURIComponent(FILE_FIELDS)}`;
    const response = await this.request(params.scope, url, {
      method: 'POST',
      headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
      body,
    });
    return toDriveFile((await response.json()) as RawFile);
  }

  /** Replaces a file's content (used by shared group files). */
  async updateFileContent(
    id: string,
    data: Uint8Array,
    mimeType: string,
    scope: DriveScope,
  ): Promise<DriveFile> {
    const url = `${UPLOAD_API}/files/${encodeURIComponent(id)}?uploadType=media&fields=${encodeURIComponent(FILE_FIELDS)}`;
    const response = await this.request(scope, url, {
      method: 'PATCH',
      headers: { 'Content-Type': mimeType },
      body: new Blob([new Uint8Array(data)], { type: mimeType }),
    });
    return toDriveFile((await response.json()) as RawFile);
  }

  async deleteFile(id: string, scope: DriveScope): Promise<void> {
    await this.request(scope, `${API}/files/${encodeURIComponent(id)}`, { method: 'DELETE' });
  }

  /** Shares a file with a Google account (Drive sends the notification email). */
  async createPermission(
    fileId: string,
    grant: { emailAddress: string; role: 'writer' | 'reader'; emailMessage?: string },
    scope: DriveScope,
  ): Promise<void> {
    const query = new URLSearchParams({ sendNotificationEmail: 'true' });
    if (grant.emailMessage) query.set('emailMessage', grant.emailMessage);
    await this.request(
      scope,
      `${API}/files/${encodeURIComponent(fileId)}/permissions?${query.toString()}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'user', role: grant.role, emailAddress: grant.emailAddress }),
      },
    );
  }

  /**
   * Opens the Google Picker showing one file. Picking it grants this app (`drive.file`) access
   * to the file for the signed-in user. Resolves with the picked id, or null when closed.
   */
  async pickFile(params: {
    fileId: string;
    apiKey: string;
    appId: string;
    locale: string;
  }): Promise<string | null> {
    const token = this.accessToken('file');
    const picker = await this.loadPicker();
    return new Promise<string | null>((resolve) => {
      const view = new picker.DocsView(picker.ViewId.DOCS)
        .setMode(picker.DocsViewMode.LIST)
        .setIncludeFolders(false)
        .setMimeTypes('application/json')
        .setFileIds(params.fileId);
      new picker.PickerBuilder()
        .addView(view)
        .enableFeature(picker.Feature.NAV_HIDDEN)
        .setOAuthToken(token)
        .setDeveloperKey(params.apiKey)
        .setAppId(params.appId)
        .setLocale(params.locale)
        .setCallback((data) => {
          const action = data[picker.Response.ACTION];
          if (action === picker.Action.PICKED) {
            const documents = data[picker.Response.DOCUMENTS];
            const first: unknown = Array.isArray(documents) ? documents[0] : undefined;
            const id =
              first && typeof first === 'object'
                ? (first as Record<string, unknown>)[picker.Document.ID]
                : undefined;
            resolve(typeof id === 'string' && id ? id : null);
          } else if (action === picker.Action.CANCEL) {
            resolve(null);
          }
        })
        .build()
        .setVisible(true);
    });
  }

  private loadPicker(): Promise<PickerApi> {
    this.pickerPromise ??= (async () => {
      await this.loadPickerScriptImpl();
      const gapi = typeof window === 'undefined' ? undefined : window.gapi;
      if (!gapi) throw new DriveError('offline');
      await new Promise<void>((resolve, reject) => {
        gapi.load('picker', {
          callback: resolve,
          onerror: () => reject(new DriveError('offline')),
          timeout: PICKER_LOAD_TIMEOUT_MS,
          ontimeout: () => reject(new DriveError('offline')),
        });
      });
      const picker = window.google?.picker;
      if (!picker) throw new DriveError('offline');
      return picker;
    })().catch((error: unknown) => {
      this.pickerPromise = null;
      throw error;
    });
    return this.pickerPromise;
  }

  /** Removes every non-owner permission (stop sharing). */
  async removeSharing(fileId: string, scope: DriveScope): Promise<void> {
    const body = (await this.json(
      scope,
      `${API}/files/${encodeURIComponent(fileId)}/permissions?fields=permissions(id,role)`,
    )) as { permissions?: { id?: string; role?: string }[] };
    for (const permission of body.permissions ?? []) {
      if (!permission.id || permission.role === 'owner') continue;
      await this.request(
        scope,
        `${API}/files/${encodeURIComponent(fileId)}/permissions/${encodeURIComponent(permission.id)}`,
        { method: 'DELETE' },
      );
    }
  }

  private accessToken(scope: DriveScope): string {
    if (!this.token || !this.hasScope(scope)) throw new DriveError('expired');
    return this.token.value;
  }

  private async request(scope: DriveScope, url: string, init: RequestInit = {}): Promise<Response> {
    const token = this.accessToken(scope);
    let response: Response;
    try {
      response = await this.fetchImpl(url, {
        ...init,
        headers: { ...(init.headers ?? {}), Authorization: `Bearer ${token}` },
      });
    } catch {
      throw new DriveError('offline');
    }
    if (!response.ok) {
      const code = await driveErrorCode(response);
      if (code === 'expired') this.token = null;
      throw new DriveError(code);
    }
    return response;
  }

  private async json(scope: DriveScope, url: string): Promise<unknown> {
    const response = await this.request(scope, url);
    const text = await response.text();
    try {
      return text ? (JSON.parse(text) as unknown) : {};
    } catch {
      throw new DriveError('generic');
    }
  }
}
