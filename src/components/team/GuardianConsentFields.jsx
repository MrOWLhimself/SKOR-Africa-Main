import React from 'react';
import { ShieldCheck } from 'lucide-react';
import { ageFrom, RELATIONSHIPS } from '@/lib/guardianConsent';

const input = 'mt-2 min-h-11 w-full rounded-xl border border-border bg-background px-3';

/** Date of birth, and for under-18s the parent/guardian consent block. `value` holds the EMPTY_GUARDIAN keys. */
export default function GuardianConsentFields({ value, onChange, required = true, managerMode = false }) {
  const set = (key, v) => onChange({ ...value, [key]: v });
  const age = ageFrom(value.date_of_birth);
  const minor = age != null && age >= 0 && age < 18;
  const today = new Date().toISOString().slice(0, 10);
  return (
    <div className="space-y-4">
      <label className="block text-sm">Date of birth{required ? '' : ' (recommended)'}
        <input type="date" aria-label="Date of birth" value={value.date_of_birth} max={today} min="1940-01-01" required={required}
          onChange={(e) => set('date_of_birth', e.target.value)} className={input} />
        {age != null && age >= 0 && <span className="mt-1 block text-xs text-muted-foreground">Age {age}{minor ? ' · under 18, so a parent or guardian must agree below' : ''}</span>}
      </label>
      {minor && (
        <fieldset className="space-y-3 rounded-2xl border border-amber-500/40 bg-amber-500/5 p-4">
          <legend className="flex items-center gap-2 px-1 text-sm font-bold"><ShieldCheck className="h-4 w-4 text-amber-500" /> Parent or guardian consent</legend>
          <p className="text-xs text-muted-foreground">
            {managerMode ? 'Only fill this in after you have spoken to the parent or guardian, or hold their signed form.' : 'Fill this in with your parent or guardian. The organiser may call them to confirm.'}
          </p>
          <label className="block text-sm">Parent or guardian's full name
            <input aria-label="Parent or guardian's full name" value={value.guardian_name} onChange={(e) => set('guardian_name', e.target.value)} required className={input} autoComplete="off" />
          </label>
          <label className="block text-sm">Their phone number
            <input aria-label="Parent or guardian's phone number" type="tel" value={value.guardian_phone} onChange={(e) => set('guardian_phone', e.target.value)} required className={input} autoComplete="off" />
          </label>
          <label className="block text-sm">Relationship to the player
            <select aria-label="Relationship to the player" value={value.guardian_relationship} onChange={(e) => set('guardian_relationship', e.target.value)} required className={input}>
              <option value="">Choose</option>{RELATIONSHIPS.map((r) => <option key={r}>{r}</option>)}
            </select>
          </label>
          <Check checked={value.consent_participation} onChange={(v) => set('consent_participation', v)} required>
            <b>I agree to this player taking part</b> in the competition, including matches and training.
          </Check>
          <Check checked={value.consent_filming} onChange={(v) => set('consent_filming', v)}>
            Matches may be <b>filmed and photographed</b>, and the player may appear in shared videos and match cards.
          </Check>
          <Check checked={value.consent_public_profile} onChange={(v) => set('consent_public_profile', v)}>
            The player may have a <b>public profile</b> with photo and stats. Without this, the photo and profile link stay hidden from the public player list.
          </Check>
          <p className="text-xs text-muted-foreground">The parent or guardian can change or withdraw this at any time by contacting the organiser.</p>
        </fieldset>
      )}
    </div>
  );
}

function Check({ checked, onChange, required, children }) {
  return (
    <label className="flex items-start gap-3 text-sm">
      <input type="checkbox" checked={!!checked} required={required} onChange={(e) => onChange(e.target.checked)} className="mt-1 h-5 w-5 shrink-0 accent-primary" />
      <span>{children}</span>
    </label>
  );
}
