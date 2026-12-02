// Under-18 players: date of birth plus a parent or guardian's consent, saved with skor_save_player_age_consent.
export const EMPTY_GUARDIAN = {
  date_of_birth: '', guardian_name: '', guardian_phone: '', guardian_relationship: '',
  consent_participation: false, consent_filming: false, consent_public_profile: false,
};
export const RELATIONSHIPS = ['Mother', 'Father', 'Guardian', 'Grandparent', 'Older sibling (18+)', 'Coach / school (with parent permission)'];

/** Age in whole years on `today`, or null for an empty or invalid date. */
export function ageFrom(dob, today = new Date()) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dob || ''));
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  let age = today.getFullYear() - y;
  if (today.getMonth() + 1 < mo || (today.getMonth() + 1 === mo && today.getDate() < d)) age -= 1;
  return age;
}

/** Throws a readable error when the age/consent part of a form is incomplete. `required` = date of birth must be given. */
export function validateAgeConsent(values, { required = true, today = new Date() } = {}) {
  const dob = values?.date_of_birth;
  if (!dob) { if (required) throw new Error('Enter the date of birth.'); return null; }
  const age = ageFrom(dob, today);
  if (age == null || age < 0 || age > 80) throw new Error('Enter a real date of birth.');
  if (age >= 18) return age;
  if (!values.guardian_name?.trim() || !values.guardian_phone?.trim() || !values.guardian_relationship?.trim()) {
    throw new Error('Under 18: enter the parent or guardian\'s name, phone number and relationship.');
  }
  if (!values.consent_participation) throw new Error('Under 18: the parent or guardian must agree to the player taking part.');
  return age;
}

export function ageConsentParameters(tournamentPlayerId, values, method = 'online') {
  const minor = (ageFrom(values.date_of_birth) ?? 99) < 18;
  return {
    p_tournament_player_id: tournamentPlayerId,
    p_date_of_birth: values.date_of_birth,
    p_guardian: minor ? {
      guardian_name: values.guardian_name.trim(), guardian_phone: values.guardian_phone.trim(),
      guardian_relationship: values.guardian_relationship.trim(), consent_participation: !!values.consent_participation,
      consent_filming: !!values.consent_filming, consent_public_profile: !!values.consent_public_profile, method,
    } : null,
  };
}

export async function saveAgeConsent(db, tournamentPlayerId, values, method) {
  if (!values?.date_of_birth) return null;
  const { data, error } = await db.rpc('skor_save_player_age_consent', ageConsentParameters(tournamentPlayerId, values, method));
  if (error) throw error;
  return data;
}

export async function consentOverview(db, tournamentId) {
  const { data, error } = await db.rpc('skor_consent_overview', { p_tournament_id: tournamentId });
  if (error) throw error;
  return data;
}
