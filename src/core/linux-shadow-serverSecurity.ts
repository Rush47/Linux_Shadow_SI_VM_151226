import type { NikolaChatMessage } from '../types/linux-shadow-transmission.ts';

/** Origin checks supplement authentication; never grant credentials. */
export function isTrustedLocalWebSocketOrigin(
  origin: string, host: string | undefined, port: number, forwardedHost?: string | string[]
): boolean {
  if (!origin || !host) return false;
  try {
    const url = new URL(origin);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.pathname !== '/' || url.search || url.hash) return false;
    const target = host.trim().toLowerCase();
    const local = new Set(['localhost', '127.0.0.1', '[::1]', '0.0.0.0'].flatMap(h => [h, `${h}:${port}`]));
    if (local.has(target) && local.has(url.host) && (url.host === target || url.port === String(port))) return true;
    if (url.protocol !== 'https:') return false;
    const explicit = (process.env.SHADOW_ALLOWED_ORIGINS ?? '').split(',').map(v => v.trim()).filter(Boolean);
    if (explicit.includes(url.origin)) return true;
    if (url.host === target && !local.has(target)) return true;
    if (process.env.SHADOW_TRUST_PROXY === 'loopback') {
      const forwarded = Array.isArray(forwardedHost) ? forwardedHost[0] : forwardedHost;
      return Boolean(forwarded && !forwarded.includes(',') && url.host === forwarded.trim().toLowerCase());
    }
    return false;
  } catch { return false; }
}

export function sanitizeServerChatHistory(
  messages: NikolaChatMessage[],
  maxMessages = 30
): NikolaChatMessage[] {
  if (!Array.isArray(messages)) return [];
  const recent = messages.slice(-maxMessages);
  // Keep base64 image data only on the latest turn (last 2 messages: user prompt + AI reply).
  // All older turns retain metadata (name, mimeType, sizeBytes, kind: 'image') but release
  // heavy dataUrl buffers to prevent mobile WebView OOM crashes (e.g. Huawei P Smart 2019 / Opera).
  const preserveDataUrlThreshold = Math.max(0, recent.length - 2);

  return recent.map((msg, idx) => {
    if (!msg.attachments || msg.attachments.length === 0) return msg;
    const isOlderTurn = idx < preserveDataUrlThreshold;
    const sanitizedAttachments = msg.attachments.map((att) => {
      if (att.kind === 'image' && att.dataUrl) {
        if (isOlderTurn || att.dataUrl.length > 95_000) {
          const stripped = { ...att };
          delete stripped.dataUrl;
          return stripped;
        }
      }
      return att;
    });
    return {
      ...msg,
      attachments: sanitizedAttachments,
    };
  });
}


/** Trust a credential-free bootstrap only for a direct, non-proxied loopback request. */
export function isDirectLoopbackRequest(remoteAddress: string | undefined, host: string | undefined, forwarded: boolean): boolean {
  if (forwarded || !['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(remoteAddress ?? '')) return false;
  try {
    const parsed = new URL('http://' + (host ?? ''));
    return ['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname) && !parsed.username && !parsed.password && parsed.pathname === '/';
  } catch { return false; }
}
