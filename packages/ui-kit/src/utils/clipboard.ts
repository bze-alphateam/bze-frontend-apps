/**
 * Copies text to the clipboard. Resolves false, never throws, when the clipboard API is missing
 * (no browser, an insecure context) or the browser refuses the write.
 */
export async function copyToClipboard(text: string): Promise<boolean> {
    try {
        if (typeof navigator === 'undefined' || !navigator.clipboard?.writeText) {
            return false;
        }
        await navigator.clipboard.writeText(text);
        return true;
    } catch {
        return false;
    }
}
