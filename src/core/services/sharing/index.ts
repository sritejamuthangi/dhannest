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

/** The URL fragment key of share links: `…/app/people#group=<payload>`. */
export const SHARE_LINK_PARAM = 'group';
