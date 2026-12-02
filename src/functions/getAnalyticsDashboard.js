// Backend function contract for legacy SDK deployment.
// Call via: skor.functions.invoke("getAnalyticsDashboard", payload)
// This file exists so the function is registered in the app package.
export default async function getAnalyticsDashboard() {
  throw new Error("Call via skor.functions.invoke('getAnalyticsDashboard', payload) — backend implementation required in legacy SDK functions runtime.");
}
