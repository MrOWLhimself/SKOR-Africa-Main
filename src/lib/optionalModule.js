// Optional integrations must never prevent the application from rendering.
export async function loadOptionalModule(loader, name) {
  try { return await loader(); }
  catch (error) {
    console.warn(`Optional ${name} module unavailable`, error);
    return { default: () => null };
  }
}
