/* global Deno */
import { createClientFromRequest } from 'npm:@skor/sdk@0.8.25';

export async function adminUpdateTournament(req) {
  try {
    const skor = createClientFromRequest(req);
    const user = await skor.auth.me();

    if (user?.email !== 'toyosolaamuludun@gmail.com') {
      return Response.json({ error: 'Unauthorized' }, { status: 403 });
    }

    const { tournament_id, updates } = await req.json();
    if (!tournament_id || !updates) {
      return Response.json({ error: 'Missing tournament_id or updates' }, { status: 400 });
    }

    const updated = await skor.asServiceRole.entities.Tournament.update(tournament_id, updates);
    return Response.json({ success: true, data: updated });
  } catch (error) {
    console.error('adminUpdateTournament error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
}

// deno-lint-ignore no-undef
Deno.serve(async (req) => {
  return adminUpdateTournament(req);
});