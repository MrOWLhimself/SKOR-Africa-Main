// A lost response does not tell us whether the server completed a deletion.
// Reconcile with a read, without automatically repeating the destructive request.
export async function removeSponsorAndVerify(id, entity) {
  let removalError;
  try {
    await entity.delete(id);
  } catch (error) {
    removalError = error;
  }

  let rows;
  try {
    rows = await entity.filter({ id });
    if (!Array.isArray(rows)) throw new Error('Invalid sponsor response');
  } catch {
    throw new Error('Could not confirm whether the sponsor was removed. Refresh the sponsor list before trying again.');
  }
  if (rows.some(row => row.id === id)) {
    throw new Error(removalError
      ? 'The sponsor is still listed. Check your connection and try removing it again.'
      : 'The sponsor is still listed. Your account may not have permission to remove it.');
  }
  return { success: true };
}
