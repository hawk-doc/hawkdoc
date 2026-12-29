/** Schemes a typed link may already carry; checked first because `tel:123` also looks like host:port. */
const LINK_SCHEME = /^(?:https?|mailto|tel|sms):/i;

const EMAIL = /^[^\s@:/?#]+@(?:[\p{L}\p{N}-]+\.)+\p{L}{2,}$/u;

/** What may follow a host: a port, then a path, query or fragment. */
const AFTER_HOST = String.raw`(?::\d+)?(?:[/?#]\S*)?$`;
const LOCAL_HOST = new RegExp(String.raw`^(?:localhost|127\.0\.0\.1)${AFTER_HOST}`, 'i');
const DOMAIN = new RegExp(
  String.raw`^(?:(?:[\p{L}\p{N}-]+\.)+(?:\p{L}{2,}|xn--[a-z0-9-]+)|\d{1,3}(?:\.\d{1,3}){3})${AFTER_HOST}`,
  'iu',
);

/**
 * Completes an address typed into the link dialog.
 *
 * Without a scheme the browser resolves `example.com` against HawkDoc's own
 * address, so the link opens a missing page here instead of the site. Bare
 * domains get `https://`, local servers `http://`, email addresses `mailto:`.
 * Anything else (full URLs, `/paths`, `#anchors`) is returned as typed; unsafe
 * schemes such as `javascript:` are left for LinkNode to neutralise.
 */
export function completeLinkUrl(input: string): string {
  const url = input.trim();
  if (LINK_SCHEME.test(url)) return url;
  if (EMAIL.test(url)) return `mailto:${url}`;
  if (LOCAL_HOST.test(url)) return `http://${url}`;
  if (DOMAIN.test(url)) return `https://${url}`;
  return url;
}
