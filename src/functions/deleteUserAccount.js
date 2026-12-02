/* global Deno */
import { createClientFromRequest } from 'npm:@skor/sdk@0.8.25';

Deno.serve(async (req) => {
  try {
    const skor = createClientFromRequest(req);
    const user = await skor.auth.me();

    if (!user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Delete user's associated data
    const entities = [
      'PlayerProfile',
      'PlayerCareer',
      'PlayerMedia',
      'PlayerTrophy',
      'ScoutNote',
      'RefereeProfile',
      'TournamentFollower',
      'FanPost',
      'BlogPost'
    ];

    for (const entity of entities) {
      try {
        const records = await skor.asServiceRole.entities[entity].filter({ created_by: user.id });
        for (const record of records) {
          await skor.asServiceRole.entities[entity].delete(record.id);
        }
      } catch (e) {
        // Entity may not exist or have no records, continue
      }
    }

    // Delete user account
    await skor.asServiceRole.entities.User.delete(user.id);

    return Response.json({ success: true, message: 'Account deleted' });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});