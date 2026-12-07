/**
 * The limits a start request meets on the way in, so the screen can say so before sending
 * instead of showing a bare 413. Gateway: compliance-suite-gateway/gateway/routes/uc15.yaml;
 * UC-15: api/settings.py and api/upload_guard.py.
 */
export const START_LIMITS = {
    /** POST /v1/analyses, the whole JSON body (gateway per-route limit). */
    jsonBytes: 20 * 1024 * 1024,
    /** POST /v1/analyses/upload, the whole form (gateway and UC-15). */
    uploadBytes: 80 * 1024 * 1024,
    /** One PDF or Word file (UC-15). */
    fileBytes: 25 * 1024 * 1024,
    /** All text, HTML and sections in one request (UC-15). */
    textChars: 5_000_000,
    /** Documents and earlier documents together (UC-15). */
    documents: 50
} as const;

/** UC-15 reads PDF and Word (.docx) only. */
export const UPLOAD_ACCEPT = '.pdf,.docx';

export function isUploadable(file: File): boolean {
    return /\.(pdf|docx)$/i.test(file.name);
}

/** "1.4 MB", "820 KB". */
export function fmtBytes(n: number): string {
    if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} KB`;
    return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

/** The size of a JSON body as sent (UTF-8 bytes). */
export function jsonBytes(body: unknown): number {
    return new Blob([JSON.stringify(body)]).size;
}

/**
 * Plain text from a stored HTML version, for a library record whose text is empty (UC-15 needs
 * text; the HTML is still sent alongside for headings and structure).
 */
export function textFromHtml(html: string): string {
    const marked = html.replace(/<(br|\/p|\/div|\/li|\/tr|\/h[1-6]|\/section|\/article)\b[^>]*>/gi, '$&\n');
    const doc = new DOMParser().parseFromString(marked, 'text/html');
    doc.querySelectorAll('script, style, noscript').forEach((el) => el.remove());
    return (doc.body.textContent ?? '')
        .replace(/[ \t ]+/g, ' ')
        .replace(/ *\n */g, '\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
}
