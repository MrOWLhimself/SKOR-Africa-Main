/* global Deno */
import { createClientFromRequest } from 'npm:@skor/sdk@0.8.25';

export default async function handler(req) {
  try {
    const skor = createClientFromRequest(req);
    const user = await skor.auth.me();

    if (!user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    let profileId = null;
    if (req.method === 'POST') {
      const body = await req.json();
      profileId = body.profileId;
    }
    if (!profileId) {
      return Response.json({ error: 'Missing profileId' }, { status: 400 });
    }

    // Generate 6-character unique code
    const generateCode = () => {
      const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
      let code = '';
      for (let i = 0; i < 6; i++) {
        code += chars.charAt(Math.floor(Math.random() * chars.length));
      }
      return code;
    };

    const uniqueCode = generateCode();
    await skor.entities.PlayerProfile.update(profileId, { unique_code: uniqueCode });

    return Response.json({ success: true, uniqueCode });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}

// deno-lint-ignore no-undef
Deno.serve(async (req) => {
  return handler(req);
});