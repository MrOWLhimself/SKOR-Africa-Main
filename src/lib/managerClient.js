import { supabase } from '@/lib/supabase';

const MANAGER_URL = import.meta.env.VITE_MANAGER_SUPABASE_URL;
const MANAGER_KEY = import.meta.env.VITE_MANAGER_SUPABASE_PUBLISHABLE_KEY;

async function managerRequest(functionName, { method = 'GET', body } = {}) {
  if (!MANAGER_URL || !MANAGER_KEY) {
    throw new Error('SKOR Manager is not configured on this deployment.');
  }

  const { data: { session }, error: sessionError } = await supabase.auth.getSession();
  if (sessionError || !session?.access_token) {
    const error = new Error('Sign in to continue to SKOR Manager.');
    error.status = 401;
    throw error;
  }

  const response = await fetch(`${MANAGER_URL}/functions/v1/${functionName}`, {
    method,
    headers: {
      apikey: MANAGER_KEY,
      Authorization: `Bearer ${session.access_token}`,
      'Content-Type': 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(payload?.error || 'SKOR Manager could not complete the request.');
    error.status = response.status;
    throw error;
  }

  return payload;
}

export const managerClient = {
  bootstrap() {
    return managerRequest('get-manager-bootstrap');
  },
  createClub(input) {
    return managerRequest('create-manager-club', { method: 'POST', body: input });
  },
  saveTeam(input) {
    return managerRequest('save-manager-team', { method: 'POST', body: input });
  },
  simulateMatch(fixtureId) {
    return managerRequest('simulate-manager-match', { method: 'POST', body: { fixtureId } });
  },
  clubOperation(action, input = {}) {
    return managerRequest('manager-club-operations', { method: 'POST', body: { action, ...input } });
  },
};
