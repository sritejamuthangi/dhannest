import { absoluteUrl } from '@/config/site';
import { JOIN_LINK_PARAM, SHARE_LINK_PARAM } from '@/core/services/sharing';
import type { SharedLinkTarget } from '@/lib/stores/ui';

/** Links this short still scan reliably as a QR code on a phone screen. */
export const MAX_QR_LINK_LENGTH = 1200;

/**
 * The full share URL. It has no language prefix on purpose: the receiver opens it in their own
 * language. The group data lives in the fragment, which browsers never send to a server.
 */
export function shareLinkUrl(payload: string): string {
  return `${absoluteUrl('/app/people')}#${SHARE_LINK_PARAM}=${payload}`;
}

/** An invite to a live group: only what the Picker needs to find the file, plus names. */
export function inviteLinkUrl(token: string): string {
  return `${absoluteUrl('/app/people')}#${JOIN_LINK_PARAM}=${token}`;
}

/** Reads a `#group=…` or `#join=…` fragment. Tolerates chat apps that percent-encode it. */
export function readShareHash(hash: string): SharedLinkTarget | null {
  const match = /^#(group|join)=(.+)$/.exec(hash);
  if (!match?.[1] || !match[2]) return null;
  let payload = match[2];
  try {
    payload = decodeURIComponent(payload);
  } catch {
    /* keep it as it is; decoding validates it later */
  }
  payload = payload.trim();
  if (!payload) return null;
  return { kind: match[1] === SHARE_LINK_PARAM ? 'snapshot' : 'invite', payload };
}
