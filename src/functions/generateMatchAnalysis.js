// Backend function contract for legacy SDK deployment.
// Call via: skor.functions.invoke("generateMatchAnalysis", payload)
// This file exists so the function is registered in the app package.
export default async function generateMatchAnalysis() {
  throw new Error("Call via skor.functions.invoke('generateMatchAnalysis', payload) — backend implementation required in legacy SDK functions runtime.");
}
