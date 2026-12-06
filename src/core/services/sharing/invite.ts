/**
 * Invite links for live groups: `…/app/people#join=<token>`, token = base64url(JSON).
 * They hold only what the Picker needs to find the file plus names for the greeting, so they stay
 * short enough for a QR code. Opening one still requires Google access to the file.
 */
import { z } from 'zod';
import { idSchema, SharedGroupError } from '@/core/domain';
import { fromBase64Url, toBase64Url } from './base64url';

const INVITE_VERSION = 1;
const MAX_TOKEN_LENGTH = 2048;

export interface LiveInvite {
  fileId: string;
  groupId: string;
  groupName: string;
  /** The inviter's name in the group. */
  from: string;
}

const inviteSchema = z.object({
  v: z.literal(INVITE_VERSION),
  f: z.string().regex(/^[\w-]{10,200}$/),
  g: idSchema,
  n: z.string().trim().min(1).max(80),
  b: z.string().trim().max(80),
});

export function encodeInvite(invite: LiveInvite): string {
  const json = JSON.stringify({
    v: INVITE_VERSION,
    f: invite.fileId,
    g: invite.groupId,
    n: invite.groupName,
    b: invite.from,
  });
  return toBase64Url(new TextEncoder().encode(json));
}

export function decodeInvite(token: string): LiveInvite {
  const text = token.trim();
  if (!text || text.length > MAX_TOKEN_LENGTH) throw new SharedGroupError('invalid');
  let value: unknown;
  try {
    value = JSON.parse(new TextDecoder().decode(fromBase64Url(text)));
  } catch {
    throw new SharedGroupError('invalid');
  }
  const version = z.object({ v: z.int() }).safeParse(value);
  if (version.success && version.data.v > INVITE_VERSION) {
    throw new SharedGroupError('newerVersion');
  }
  const parsed = inviteSchema.safeParse(value);
  if (!parsed.success) throw new SharedGroupError('invalid');
  return {
    fileId: parsed.data.f,
    groupId: parsed.data.g,
    groupName: parsed.data.n,
    from: parsed.data.b,
  };
}
