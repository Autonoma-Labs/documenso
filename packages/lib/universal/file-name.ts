/**
 * Derive an envelope title from an uploaded file's name.
 *
 * Upload entry points default the envelope title to the file name, which left
 * the extension in the title a signer eventually sees ("Employment Agreement
 * .pdf"). Envelope *items* already drop it (see `createEnvelope`), so the
 * envelope and the item it contains disagreed on their own name.
 *
 * Only the extension is removed, and only when there is a stem to keep, so a
 * dotfile-style name like ".pdf" is returned untouched rather than emptied.
 * Titles a caller supplies explicitly (the API, templates) never pass through
 * here.
 */
export const envelopeTitleFromFileName = (fileName: string) => {
  const lastDot = fileName.lastIndexOf('.');

  if (lastDot <= 0) {
    return fileName;
  }

  return fileName.slice(0, lastDot);
};
