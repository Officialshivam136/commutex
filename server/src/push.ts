import { GoogleAuth } from 'google-auth-library';
import { Types } from 'mongoose';
import { DeviceToken, User } from './db/models.js';

/** What goes to a phone. Kept short: lock screens are public, so no more than the in-app notice says. */
export interface PushMessage {
  title: string;
  body: string;
  /** App route to open, e.g. /app/rides/ID. */
  link: string | null;
}

export interface Pusher {
  send(userId: Types.ObjectId, message: PushMessage): Promise<void>;
}

/** Used when push is not configured (development, tests without a fake): does nothing. */
export const noPush: Pusher = { async send() {} };

let current: Pusher = noPush;
export const setPusher = (p: Pusher) => {
  current = p;
};

/** Called for every in-app notification. Never throws: a push failure must not break the action that caused it. */
export async function pushToUser(userId: Types.ObjectId | string, message: PushMessage): Promise<void> {
  try {
    await current.send(new Types.ObjectId(String(userId)), message);
  } catch (e) {
    console.error('[push] failed', e instanceof Error ? e.message : e);
  }
}

interface ServiceAccount {
  project_id: string;
  client_email: string;
  private_key: string;
}

/**
 * Firebase Cloud Messaging (HTTP v1). Needs a Firebase project's service-account key in FCM_SERVICE_ACCOUNT_JSON.
 * Tokens FCM says are gone are deleted, so dead phones don't pile up.
 */
export class FcmPusher implements Pusher {
  private readonly auth: GoogleAuth;
  private readonly url: string;

  constructor(serviceAccountJson: string) {
    const sa = JSON.parse(serviceAccountJson) as ServiceAccount;
    if (!sa.project_id || !sa.client_email || !sa.private_key)
      throw new Error('FCM_SERVICE_ACCOUNT_JSON is missing project_id, client_email or private_key.');
    this.auth = new GoogleAuth({ credentials: sa, scopes: ['https://www.googleapis.com/auth/firebase.messaging'] });
    this.url = `https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`;
  }

  async send(userId: Types.ObjectId, message: PushMessage): Promise<void> {
    const user = await User.findById(userId, { status: 1 }).lean();
    if (!user || user.status !== 'ACTIVE') return;
    const devices = await DeviceToken.find({ userId }).lean();
    if (!devices.length) return;
    const client = await this.auth.getClient();
    const { token: accessToken } = await client.getAccessToken();
    await Promise.all(
      devices.map(async (d) => {
        const res = await fetch(this.url, {
          method: 'POST',
          headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            message: {
              token: d.token,
              notification: { title: message.title, body: message.body },
              data: message.link ? { link: message.link } : {},
              android: { priority: 'HIGH' },
            },
          }),
        });
        if (res.ok) return;
        const err = (await res.json().catch(() => null)) as { error?: { status?: string } } | null;
        // The phone uninstalled the app or the token expired: forget it.
        if (err?.error?.status === 'UNREGISTERED' || err?.error?.status === 'INVALID_ARGUMENT')
          await DeviceToken.deleteOne({ _id: d._id });
        else console.error('[push] FCM error', res.status, err?.error?.status);
      }),
    );
  }
}
