/**
 * localStorage key and value recording that the visitor read the storage
 * disclosure. Shared by the banner (`components/storage-disclosure.tsx`) and
 * the pre-paint script (`components/theme-script.tsx`), which hides the band
 * before first paint for returning visitors. Plain module: a `'use client'`
 * file cannot export values to a server component.
 */
export const PRIVACY_ACK_KEY = 'megasena-privacy-ack';
export const PRIVACY_ACK_VERSION = '2026-05-20';
