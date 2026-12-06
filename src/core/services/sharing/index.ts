export {
  buildSharedGroupFile,
  groupInfo,
  isNewer,
  mergeSharedGroupFiles,
  parseSharedGroupFile,
  sameContent,
  serializeSharedGroupFile,
  sharedContent,
  summarizeSharedGroupFile,
  type SharedGroupSource,
  type SharedGroupSummary,
} from './snapshot';
export {
  createSharingService,
  type SharedGroupImportOptions,
  type SharedGroupImportResult,
  type SharedGroupLocalState,
  type SharedGroupPreview,
  type SharingService,
} from './service';
export {
  createLiveGroupService,
  createMemoryLiveGroupStore,
  decodeGroupFileBytes,
  disabledSharedGroupPort,
  encodeGroupFileBytes,
  sharedGroupErrorCode,
  type LiveGroupService,
  type LiveSyncResult,
  type OpenedInvite,
} from './live';
export { decodeInvite, encodeInvite, type LiveInvite } from './invite';

/** The URL fragment key of share links: `…/app/people#group=<payload>`. */
export const SHARE_LINK_PARAM = 'group';
/** The URL fragment key of live-group invites: `…/app/people#join=<token>`. */
export const JOIN_LINK_PARAM = 'join';
