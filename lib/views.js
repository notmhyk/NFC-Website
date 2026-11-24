// Non-blocking view counter helper for public NFC card pages.

/**
 * Increments the view count for a client row by 1.
 * Swallows database errors so public card rendering is never disrupted.
 */
export async function incrementClientViews(db, clientId) {
  if (!db || !Number.isInteger(clientId) || clientId <= 0) {
    return;
  }

  try {
    await db
      .prepare('UPDATE clients SET views = views + 1 WHERE id = ?')
      .bind(clientId)
      .run();
  } catch (err) {
    console.error('Failed to increment client views:', err);
  }
}
