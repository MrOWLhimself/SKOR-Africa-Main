/* global Deno */
import { createClientFromRequest } from 'npm:@skor/sdk@0.8.25';

Deno.serve(async (req) => {
  try {
    const skor = createClientFromRequest(req);
    const user = await skor.auth.me();

    if (!user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const payload = await req.json();
    const { recipient_whatsapp, message_type, data } = payload;

    if (!recipient_whatsapp || !message_type) {
      return Response.json({ error: 'Missing recipient_whatsapp or message_type' }, { status: 400 });
    }

    let messageText = '';

    switch (message_type) {
      case 'team_registered':
        messageText = `✅ Your team "${data.team_name}" has been registered for "${data.tournament_name}"!\n\nView tournament: ${data.tournament_url}`;
        break;

      case 'match_scheduled':
        messageText = `⚽ Match Scheduled!\n\n${data.home_team} vs ${data.away_team}\n🗓️ ${data.match_date}\n⏰ ${data.match_time || 'TBD'}\n\nTournament: ${data.tournament_name}`;
        break;

      case 'match_result':
        messageText = `🏆 Match Result!\n\n${data.home_team} ${data.home_score} - ${data.away_score} ${data.away_team}\n\n${data.tournament_name}`;
        break;

      case 'standings_update':
        messageText = `📊 ${data.tournament_name} - ${data.stage || 'Group'} Stage Standings Updated!\n\nYour team: ${data.team_name}\nPosition: ${data.position}\nPoints: ${data.points}\n\nView full standings: ${data.standings_url}`;
        break;

      case 'knockout_qualified':
        messageText = `🎉 Congratulations! "${data.team_name}" has qualified for the ${data.next_stage}!\n\nTournament: ${data.tournament_name}`;
        break;

      case 'custom':
        messageText = data.message;
        break;

      default:
        return Response.json({ error: 'Unknown message_type' }, { status: 400 });
    }

    // Format WhatsApp number: ensure it starts with + and is valid
    const formatted = recipient_whatsapp.replace(/\D/g, '');
    const whatsappUrl = `https://wa.me/${formatted}?text=${encodeURIComponent(messageText)}`;

    // Log notification intent (in production, integrate with WhatsApp Business API)
    console.log(`WhatsApp message queued for ${recipient_whatsapp}`);
    console.log(`Message: ${messageText}`);

    return Response.json({
      success: true,
      message_type,
      recipient: recipient_whatsapp,
      preview: messageText,
      whatsapp_link: whatsappUrl,
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});