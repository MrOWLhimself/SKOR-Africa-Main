// Backend function contract for legacy SDK deployment.
// Call via: skor.functions.invoke("notifyClubPlayerAdded", payload)
// This file exists so the function is registered in the app package.
export default async function notifyClubPlayerAdded() {
  throw new Error("Call via skor.functions.invoke('notifyClubPlayerAdded', payload) — backend implementation required in legacy SDK functions runtime.");
}
