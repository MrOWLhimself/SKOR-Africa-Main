// Backend function contract for legacy SDK deployment.
// Call via: skor.functions.invoke("recalculate_standings", payload)
// This file exists so the function is registered in the app package.
export default async function recalculate_standings() {
  throw new Error("Call via skor.functions.invoke('recalculate_standings', payload) — backend implementation required in legacy SDK functions runtime.");
}
