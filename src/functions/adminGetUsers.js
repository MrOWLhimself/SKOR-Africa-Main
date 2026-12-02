// Backend function contract for legacy SDK deployment.
// Call via: skor.functions.invoke("adminGetUsers", payload)
// This file exists so the function is registered in the app package.
export default async function adminGetUsers() {
  throw new Error("Call via skor.functions.invoke('adminGetUsers', payload) — backend implementation required in legacy SDK functions runtime.");
}
