export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (!text) return false;

  // 1) Prefer modern Async Clipboard API when available in a secure context
  if (
    typeof navigator !== 'undefined' &&
    navigator.clipboard &&
    typeof navigator.clipboard.writeText === 'function' &&
    (typeof window === 'undefined' || window.isSecureContext)
  ) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to legacy execCommand fallback (common inside iframes)
    }
  }

  // 2) Fallback: offscreen textarea + document.execCommand('copy') (works on HTTP & iframes)
  if (typeof document === 'undefined') return false;
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.top = '-9999px';
    textarea.style.left = '-9999px';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);

    const prevSelection = document.getSelection();
    const prevRange =
      prevSelection && prevSelection.rangeCount > 0 ? prevSelection.getRangeAt(0) : null;

    textarea.focus();
    textarea.select();
    textarea.setSelectionRange(0, textarea.value.length);

    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);

    if (prevSelection && prevRange) {
      prevSelection.removeAllRanges();
      prevSelection.addRange(prevRange);
    }
    return Boolean(ok);
  } catch {
    return false;
  }
}
