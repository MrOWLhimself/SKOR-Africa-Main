// Backend function stub — real implementation is in /functions/paystackInit.js (Deno)
// Call this via: skor.functions.invoke("paystackInit", { email, amount_kobo, team_id, tournament_id, callback_url, organizer_email })
// Initializes a Paystack payment transaction with split payment support for organizer subaccounts.
// Returns: { authorization_url, reference }
export default async function paystackInit() {
  throw new Error("Call via skor.functions.invoke('paystackInit', payload) — this is a backend function.");
}