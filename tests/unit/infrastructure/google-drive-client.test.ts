// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DriveError } from '@/core/repositories';
import { GoogleDriveClient } from '@/infrastructure/google-drive/client';

interface FakeTokenClient {
  requestAccessToken: () => void;
}

interface FakeOauth2 {
  initTokenClient: (config: {
    client_id: string;
    scope: string;
    access_type?: string;
    callback: (response: { access_token?: string; expires_at?: number }) => void;
    error_callback?: (error: unknown) => void;
  }) => FakeTokenClient;
  revoke: (token: string, callback?: (error?: unknown) => void) => void;
}

let initConfig: {
  client_id: string;
  scope: string;
  access_type?: string;
  callback: (response: { access_token?: string; expires_at?: number }) => void;
  error_callback?: (error: unknown) => void;
} | null = null;
let lastClient: FakeTokenClient | null = null;

function installFakeGoogle() {
  initConfig = null;
  lastClient = null;
  const oauth2: FakeOauth2 = {
    initTokenClient: (config) => {
      initConfig = config;
      lastClient = {
        requestAccessToken: () =>
          config.callback({
            access_token: 'tok-123',
            expires_at: Math.floor(Date.now() / 1000) + 3600,
          }),
      };
      return lastClient;
    },
    revoke: () => undefined,
  };
  Object.defineProperty(window, 'google', {
    configurable: true,
    value: {
      accounts: {
        oauth2,
      },
    },
  });
}

function jsonResponse(body: unknown, status = 200): unknown {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
    text: async () => JSON.stringify(body),
  } as unknown as Response;
}

describe('GoogleDriveClient', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    installFakeGoogle();
  });

  it('is configured only when a Google OAuth client id is set', () => {
    expect(new GoogleDriveClient({ clientId: '  client-1  ' }).isConfigured()).toBe(true);
    expect(new GoogleDriveClient({ clientId: '   ' }).isConfigured()).toBe(false);
  });

  it('connects through the identity token flow with the drive.file scope', async () => {
    const client = new GoogleDriveClient({ clientId: 'client-1' });
    await client.connect();
    expect(initConfig?.client_id).toBe('client-1');
    expect(initConfig?.scope).toBe('https://www.googleapis.com/auth/drive.file');
    expect(initConfig?.access_type).toBe('offline');
    expect(client.isConnected()).toBe(true);
  });

  it('lists backups from the private Drive app folder', async () => {
    const fetchMock = vi.fn();
    const client = new GoogleDriveClient({
      clientId: 'client-1',
      fetchImpl: fetchMock as unknown as typeof fetch,
    });
    await client.connect();
    fetchMock.mockResolvedValue(
      jsonResponse({
        files: [
          {
            id: 'f1',
            name: 'dhannest-2026-03-15.zip',
            sizeBytes: 2048,
            modifiedTime: '2026-03-15T10:00:00.000Z',
          },
        ],
      }),
    );
    await expect(client.listBackups()).resolves.toEqual([
      {
        id: 'f1',
        name: 'dhannest-2026-03-15.zip',
        sizeBytes: 2048,
        modifiedTime: '2026-03-15T10:00:00.000Z',
      },
    ]);
  });

  it('uploads a backup archive to the private app folder', async () => {
    const fetchMock = vi.fn();
    const client = new GoogleDriveClient({
      clientId: 'client-1',
      fetchImpl: fetchMock as unknown as typeof fetch,
    });
    await client.connect();
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ id: 'file-9' }))
      .mockResolvedValueOnce(jsonResponse({ id: 'file-9' }));
    await expect(
      client.uploadBackup(new Uint8Array([1, 2, 3]), 'dhannest-2026-03-15.zip'),
    ).resolves.toEqual({
      id: 'file-9',
      name: 'dhannest-2026-03-15.zip',
      sizeBytes: 3,
      modifiedTime: expect.any(String),
    });
  });

  it('downloads a backup archive and its metadata', async () => {
    const fetchMock = vi.fn();
    const client = new GoogleDriveClient({
      clientId: 'client-1',
      fetchImpl: fetchMock as unknown as typeof fetch,
    });
    await client.connect();
    fetchMock
      .mockResolvedValueOnce(
        jsonResponse({
          id: 'f1',
          name: 'dhannest-2026-03-15.zip',
          sizeBytes: 3,
          modifiedTime: '2026-03-15T10:00:00.000Z',
        }),
      )
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        arrayBuffer: async () => new ArrayBuffer(3),
      } as unknown as Response);
    const result = await client.downloadBackup('f1');
    expect(result.file.id).toBe('f1');
    expect(result.bytes.byteLength).toBe(3);
  });

  it('deletes a Drive backup', async () => {
    const fetchMock = vi.fn();
    const client = new GoogleDriveClient({
      clientId: 'client-1',
      fetchImpl: fetchMock as unknown as typeof fetch,
    });
    await client.connect();
    fetchMock.mockResolvedValue({ ok: true, status: 204 } as unknown as Response);
    await expect(client.deleteBackup('f1')).resolves.toBeUndefined();
  });

  it('maps network failures to the offline drive error', async () => {
    const fetchMock = vi.fn();
    const client = new GoogleDriveClient({
      clientId: 'client-1',
      fetchImpl: fetchMock as unknown as typeof fetch,
    });
    await client.connect();
    fetchMock.mockRejectedValue(new Error('network down'));
    await expect(client.listBackups()).rejects.toMatchObject({ code: 'offline' });
    await expect(client.uploadBackup(new Uint8Array([1]), 'x.zip')).rejects.toMatchObject({
      code: 'offline',
    });
    await expect(client.deleteBackup('f1')).rejects.toMatchObject({ code: 'offline' });
  });

  it('maps Drive API failures to drive error codes', async () => {
    const fetchMock = vi.fn();
    const client = new GoogleDriveClient({
      clientId: 'client-1',
      fetchImpl: fetchMock as unknown as typeof fetch,
    });
    await client.connect();
    fetchMock.mockResolvedValue({ ok: false, status: 404 } as unknown as Response);
    await expect(client.deleteBackup('missing')).rejects.toBeInstanceOf(DriveError);
    await expect(client.deleteBackup('missing')).rejects.toMatchObject({ code: 'notFound' });
  });
});
