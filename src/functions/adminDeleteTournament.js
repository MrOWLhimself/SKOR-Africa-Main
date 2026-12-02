/* global Deno */
import { createClientFromRequest } from 'npm:@skor/sdk@0.8.25';

export async function adminDeleteTournament(req) {
  try {
    const skor = createClientFromRequest(req);
    const user = await skor.auth.me();

    if (user?.email !== 'toyosolaamuludun@gmail.com') {
      return Response.json({ error: 'Unauthorized' }, { status: 403 });
    }

    const { tournamentId } = await req.json();
    if (!tournamentId) {
      return Response.json({ error: 'Missing tournamentId' }, { status: 400 });
    }

    await skor.asServiceRole.entities.Tournament.delete(tournamentId);
    return Response.json({ success: true });
  } catch (error) {
    console.error('adminDeleteTournament error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
}

// deno-lint-ignore no-undef
Deno.serve(async (req) => {
  return adminDeleteTournament(req);
});