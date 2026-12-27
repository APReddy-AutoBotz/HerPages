/**
 * Closes her notebook in an order that leaves nothing of hers on the screen, whatever goes wrong on the way.
 *
 * Her screens go first, so that nothing of hers is drawn while the notebook closes. Then everything that is open is
 * closed, each thing even if the one before it failed. Then the app settles on what is there now, also after a
 * failure: a notebook that could not be closed properly must not stay on the screen as if nothing had happened.
 * Whoever asked hears of the first failure once all of that is done.
 */
export async function closeNotebook(hide: () => void, closings: (() => Promise<unknown>)[], settle: () => Promise<void>): Promise<void> {
  hide();
  let failed: { why: unknown } | null = null;
  for (const close of closings) {
    try {
      await close();
    } catch (why) {
      failed ??= { why };
    }
  }
  await settle();
  if (failed) throw failed.why;
}
