import { describe, expect, it } from 'vitest';
import { buildPushPayload } from '@block65/webcrypto-web-push';

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

describe('Maintained Web Push library (@block65/webcrypto-web-push)', () => {
  it('builds a valid aes128gcm encrypted payload and VAPID header', async () => {
    const vapidKeyPair = await crypto.subtle.generateKey(
      { name: 'ECDSA', namedCurve: 'P-256' },
      true,
      ['sign', 'verify'],
    );
    const vapidJwk = await crypto.subtle.exportKey('jwk', vapidKeyPair.privateKey);
    const vapidPubRaw = new Uint8Array(await crypto.subtle.exportKey('raw', vapidKeyPair.publicKey));

    const uaKeyPair = await crypto.subtle.generateKey(
      { name: 'ECDH', namedCurve: 'P-256' },
      true,
      ['deriveBits'],
    );
    const uaPubRaw = new Uint8Array(await crypto.subtle.exportKey('raw', uaKeyPair.publicKey));
    const authSecret = crypto.getRandomValues(new Uint8Array(16));

    const requestInit = await buildPushPayload(
      {
        data: {
          type: 'test',
          title: 'Sticknotes Test Push',
          body: 'Hey bro, Sticknotes push notifications are working on this device!',
        },
        options: { ttl: 86400, urgency: 'high' },
      },
      {
        endpoint: 'https://fcm.googleapis.com/fcm/send/example-token',
        expirationTime: null,
        keys: {
          p256dh: toBase64Url(uaPubRaw),
          auth: toBase64Url(authSecret),
        },
      },
      {
        subject: 'mailto:sticknotes@example.com',
        publicKey: toBase64Url(vapidPubRaw),
        privateKey: vapidJwk.d!,
      },
    );

    expect(requestInit.method.toUpperCase()).toBe('POST');
    expect(requestInit.headers['content-encoding']).toBe('aes128gcm');
    expect(requestInit.headers['content-type']).toBe('application/octet-stream');
    expect(requestInit.headers.authorization.startsWith('vapid t=')).toBe(true);
    expect(requestInit.body).toBeInstanceOf(Uint8Array);
    expect(requestInit.body.byteLength).toBe(4096);
  });
});
