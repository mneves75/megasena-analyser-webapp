// The site's own prefixes are never treated as a probe.
const APP_PATH = /^\/(?:dashboard|resultados|concurso|numeros|mega-da-virada|about|privacy|terms|api|assets|fonts|\.well-known)(?:\/|$)|^\/(?:apple-)?icon(?:[./_-]|\d|$)/i;
const SCANNER_PREFIX = /^\/(?:wp-(?:admin|content|includes)|\.env|\.git|phpmyadmin|cgi-bin|vendor\/phpunit)/i;
const PHP_PATH = /\.php(?:\/|$)/i;

export function isScannerProbePath(pathname: string): boolean {
  let path = pathname;
  try {
    path = decodeURIComponent(pathname);
  } catch {
    // A malformed escape elsewhere does not hide a known raw prefix.
  }
  if (APP_PATH.test(path)) return false;
  return SCANNER_PREFIX.test(path) || PHP_PATH.test(path);
}
