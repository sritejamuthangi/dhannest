// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DriveError } from '@/core/repositories';
import {
  createDriveBackupAdapter,
  DRIVE_SCOPES,
  GoogleDriveClient,
} from '@/infrastructure/google-drive';

type TokenCallback = (response: {
  access_token?: string;
  expires_in?: number;
  scope?: string;
}) => void;

/** Installs a fake Google Identity Services object; returns the configs it was called with. */
function installFakeGoogle(grant: (requested: string) => string = (requested) => requested) {
  const configs: { scope: string; include_granted_scopes?: boolean }[] = [];
  const revoked: string[] = [];
  window.google = {
    accounts: {
      oauth2: {
        initTokenClient: (config: {
          scope: string;
          include_granted_scopes?: boolean;
          callback: TokenCallback;
        }) => {
          configs.push(config);
          return {
            requestAccessToken: () =>
              config.callback({
                access_token: `token-${configs.length}`,
                expires_in: 3599,
                scope: grant(config.scope),
              }),
          };
        },
        revoke: (token: string) => revoked.push(token),
      },
    },
  };
  return { configs, revoked };
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

async function connectedClient(fetchImpl: typeof fetch) {
  installFakeGoogle();
  const client = new GoogleDriveClient({ clientId: 'client-1', fetchImpl });
  await client.authorize(['appData']);
  return client;
}

afterEach(() => {
  delete window.google;
  vi.restoreAllMocks();
});

describe('GoogleDriveClient', () => {
  it('is configured only with an OAuth client id', () => {
    expect(new GoogleDriveClient({ clientId: ' id ' }).isConfigured()).toBe(true);
    expect(new GoogleDriveClient({ clientId: '  ' }).isConfigured()).toBe(false);
  });

  it('loads Google Identity Services before asking for a token', async () => {
    const loadScript = vi.fn(async () => {
      installFakeGoogle();
    });
    const client = new GoogleDriveClient({ clientId: 'client-1', loadScript });
    await client.authorize(['appData']);
    expect(loadScript).toHaveBeenCalledTimes(1);
    expect(client.hasScope('appData')).toBe(true);
    expect(client.hasScope('file')).toBe(false);
  });

  it('requests the app-data scope and adds scopes incrementally', async () => {
    const { configs } = installFakeGoogle();
    const client = new GoogleDriveClient({ clientId: 'client-1' });
    await client.authorize(['appData']);
    await client.authorize(['appData']); // already granted: no second popup
    expect(configs).toHaveLength(1);
    expect(configs[0]?.scope).toBe(DRIVE_SCOPES.appData);
    expect(configs[0]?.include_granted_scopes).toBe(true);
    await client.authorize(['file']);
    expect(configs[1]?.scope.split(' ').sort()).toEqual(
      [DRIVE_SCOPES.appData, DRIVE_SCOPES.file].sort(),
    );
    expect(client.hasScope('appData') && client.hasScope('file')).toBe(true);
  });

  it('rejects when the user does not grant the requested scope', async () => {
    installFakeGoogle(() => 'openid');
    const client = new GoogleDriveClient({ clientId: 'client-1' });
    await expect(client.authorize(['appData'])).rejects.toMatchObject({ code: 'denied' });
    expect(client.hasScope('appData')).toBe(false);
  });

  it('expires tokens from expires_in and never opens a popup in the background', async () => {
    let now = 1_000_000;
    installFakeGoogle();
    const fetchImpl = vi.fn<typeof fetch>();
    const client = new GoogleDriveClient({ clientId: 'client-1', fetchImpl, now: () => now });
    await client.authorize(['appData']);
    now += 3599 * 1000;
    expect(client.hasScope('appData')).toBe(false);
    await expect(client.listFiles({ scope: 'appData' })).rejects.toMatchObject({
      code: 'expired',
    });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('lists every page and parses sizes', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        json({
          files: [{ id: 'a', name: 'a.zip', size: '2048', modifiedTime: '2026-03-15T10:00:00Z' }],
          nextPageToken: 'next',
        }),
      )
      .mockResolvedValueOnce(
        json({ files: [{ id: 'b', name: 'b.zip', appProperties: { k: 'v' } }] }),
      );
    const client = await connectedClient(fetchImpl);
    const files = await client.listFiles({ scope: 'appData', spaces: 'appDataFolder', q: 'x' });
    expect(files.map((file) => [file.id, file.size])).toEqual([
      ['a', 2048],
      ['b', 0],
    ]);
    expect(files[1]?.appProperties).toEqual({ k: 'v' });
    const firstUrl = new URL(String(fetchImpl.mock.calls[0]?.[0]));
    expect(firstUrl.origin + firstUrl.pathname).toBe('https://www.googleapis.com/drive/v3/files');
    expect(firstUrl.searchParams.get('fields')).toContain('files(');
    expect(firstUrl.searchParams.get('spaces')).toBe('appDataFolder');
    expect(new URL(String(fetchImpl.mock.calls[1]?.[0])).searchParams.get('pageToken')).toBe(
      'next',
    );
  });

  it('creates files with one multipart upload to the upload endpoint', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValue(json({ id: 'f1', name: 'x.zip', size: '3' }));
    const client = await connectedClient(fetchImpl);
    const file = await client.createFile({
      scope: 'appData',
      name: 'x.zip',
      parents: ['appDataFolder'],
      appProperties: { kind: 'backup' },
      mimeType: 'application/zip',
      data: new Uint8Array([1, 2, 3]),
    });
    expect(file).toMatchObject({ id: 'f1', size: 3 });
    const [url, init] = fetchImpl.mock.calls[0] ?? [];
    expect(String(url)).toMatch(
      /^https:\/\/www\.googleapis\.com\/upload\/drive\/v3\/files\?uploadType=multipart/,
    );
    expect(init?.method).toBe('POST');
    const headers = new Headers(init?.headers);
    expect(headers.get('Content-Type')).toMatch(/^multipart\/related; boundary=/);
    expect(headers.get('Authorization')).toBe('Bearer token-1');
    const body = await (init?.body as Blob).text();
    expect(body).toContain('"parents":["appDataFolder"]');
    expect(body).toContain('"appProperties":{"kind":"backup"}');
  });

  it('maps Drive failures to stable error codes', async () => {
    const reason = (value: string) => json({ error: { errors: [{ reason: value }] } }, 403);
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(reason('storageQuotaExceeded'))
      .mockResolvedValueOnce(reason('userRateLimitExceeded'))
      .mockResolvedValueOnce(reason('insufficientFilePermissions'))
      .mockResolvedValueOnce(json({}, 404))
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(json({}, 401));
    const client = await connectedClient(fetchImpl);
    for (const code of ['quota', 'rateLimit', 'denied', 'notFound', 'offline', 'expired']) {
      await expect(client.deleteFile('f1', 'appData')).rejects.toMatchObject({ code });
    }
    // A 401 drops the token, so the UI shows "connect again".
    expect(client.hasScope('appData')).toBe(false);
  });
});

describe('Drive backup adapter', () => {
  it('stores backups in the app folder, tagged as backups', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(json({ id: 'b1', name: 'dhannest.zip', size: '10' }))
      .mockResolvedValueOnce(
        json({ files: [{ id: 'b1', name: 'dhannest.zip', size: '10', modifiedTime: 't' }] }),
      );
    const client = await connectedClient(fetchImpl);
    const adapter = createDriveBackupAdapter(client);
    expect(adapter.isConnected()).toBe(true);
    await expect(adapter.uploadBackup(new Uint8Array(10), 'dhannest.zip')).resolves.toEqual({
      id: 'b1',
      name: 'dhannest.zip',
      sizeBytes: 10,
      modifiedTime: '',
    });
    await expect(adapter.listBackups()).resolves.toHaveLength(1);
    const listUrl = new URL(String(fetchImpl.mock.calls[1]?.[0]));
    expect(listUrl.searchParams.get('q')).toContain("value='backup'");
    await adapter.disconnect();
    expect(adapter.isConnected()).toBe(false);
  });

  it('reports errors as DriveError instances', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(json({}, 404));
    const adapter = createDriveBackupAdapter(await connectedClient(fetchImpl));
    await expect(adapter.deleteBackup('missing')).rejects.toBeInstanceOf(DriveError);
  });
});
