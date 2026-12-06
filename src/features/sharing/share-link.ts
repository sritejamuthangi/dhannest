import { absoluteUrl } from '@/config/site';
import { SHARE_LINK_PARAM } from '@/core/services/sharing';

/** Links this short still scan reliably as a QR code on a phone screen. */
export const MAX_QR_LINK_LENGTH = 1200;

/**
 * The full share URL. It has no language prefix on purpose: the receiver opens it in their own
 * language. The group data lives in the fragment, which browsers never send to a server.
 */
export function shareLinkUrl(payload: string): string {
  return `${absoluteUrl('/app/people')}#${SHARE_LINK_PARAM}=${payload}`;
}

/** The payload of a `#group=…` fragment, or null. Tolerates chat apps that percent-encode it. */
export function readShareHash(hash: string): string | null {
  const prefix = `#${SHARE_LINK_PARAM}=`;
  if (!hash.startsWith(prefix)) return null;
  let payload = hash.slice(prefix.length);
  try {
    payload = decodeURIComponent(payload);
  } catch {
    /* keep it as it is; decoding validates it later */
  }
  return payload.trim() || null;
}
