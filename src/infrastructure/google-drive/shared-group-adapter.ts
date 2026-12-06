/**
 * SharedGroupPort over Google Drive with the `drive.file` scope: one JSON file per live group in
 * the owner's Drive, tagged with app properties so this app can find it again. Members get access
 * by an email invite plus a pick in the Google Picker (that pick is what lets this app open a file
 * someone else created). DhanNest can never see any other file in anyone's Drive.
 */
import type { SharedGroupFileRef, SharedGroupPort } from '@/core/repositories';
import type { DriveFile, GoogleDriveClient } from './client';

const KIND = 'dhannest-group';
const MIME = 'application/json';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function toRef(file: DriveFile): SharedGroupFileRef {
  const groupId = file.appProperties.groupId;
  return {
    fileId: file.id,
    groupId: groupId && UUID.test(groupId) ? groupId : null,
    modifiedTime: file.modifiedTime,
    ownedByMe: file.ownedByMe,
  };
}

/** A readable name in Drive, e.g. "Goa trip · DhanNest.json". */
function fileName(groupName: string): string {
  const clean = groupName
    .replace(/[\\/:*?"<>|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60);
  return `${clean || 'Group'} · DhanNest.json`;
}

export function createDriveSharedGroupAdapter(
  client: GoogleDriveClient,
  picker: { apiKey: string; appId: string },
): SharedGroupPort {
  return {
    isConfigured: () => client.isConfigured() && Boolean(picker.apiKey && picker.appId),
    isConnected: () => client.hasScope('file'),
    prepare: () => client.prepare(),
    connect: () => client.authorize(['file']),
    async createFile({ groupId, name, bytes }) {
      const file = await client.createFile({
        scope: 'file',
        name: fileName(name),
        mimeType: MIME,
        appProperties: { kind: KIND, groupId },
        data: bytes,
      });
      return toRef(file);
    },
    async readFile(fileId) {
      const [file, bytes] = await Promise.all([
        client.getFile(fileId, 'file'),
        client.downloadFile(fileId, 'file'),
      ]);
      return { ref: toRef(file), bytes };
    },
    async updateFile(fileId, bytes) {
      return toRef(await client.updateFileContent(fileId, bytes, MIME, 'file'));
    },
    deleteFile: (fileId) => client.deleteFile(fileId, 'file'),
    async findFiles(groupId) {
      // Only ids we validated go into the query, so nothing can be injected into it.
      if (!UUID.test(groupId)) return [];
      const files = await client.listFiles({
        scope: 'file',
        spaces: 'drive',
        q:
          `appProperties has { key='kind' and value='${KIND}' } and ` +
          `appProperties has { key='groupId' and value='${groupId}' } and ` +
          'trashed = false',
        orderBy: 'modifiedTime desc',
        pageSize: 10,
      });
      return files.map(toRef);
    },
    invite: (fileId, email, message) =>
      client.createPermission(
        fileId,
        { emailAddress: email, role: 'writer', emailMessage: message },
        'file',
      ),
    removeSharing: (fileId) => client.removeSharing(fileId, 'file'),
    pickFile: (fileId, locale) =>
      client.pickFile({ fileId, apiKey: picker.apiKey, appId: picker.appId, locale }),
  };
}
