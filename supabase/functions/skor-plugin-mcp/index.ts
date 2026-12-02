import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { createMcpHandler, McpServer } from 'npm:@modelcontextprotocol/server@2.0.0';
import { pipeline } from 'npm:@supabase/middleware@0.5.0';
import { withOAuthProtectedResource, withSupabase } from 'npm:@supabase/server@1.6.0';
import { z } from 'npm:zod@4.3.6';
import { readCompetition } from './reads.mjs';

// Each request gets a user-scoped client. No service key or platform-wide query is used.
Deno.serve(pipeline(
  [withOAuthProtectedResource(), withSupabase({ auth: 'user' })],
  async (request, { supabase }) => {
    const handler = createMcpHandler(() => {
      const server = new McpServer({ name: 'skor-africa', version: '0.3.0' });

      const scopeFields = {
        competition_id: z.string().min(1).max(100).optional(),
        competition_slug: z.string().min(1).max(100).optional(),
        season_id: z.string().min(1).max(100).optional(),
        tournament_id: z.string().min(1).max(100).optional(),
        limit: z.number().int().min(1).max(100).default(30),
        offset: z.number().int().min(0).max(100000).default(0),
      };
      const definitions = [
        ['get_fixtures','fixtures','Scheduled and live fixtures from canonical match records. Historical overdue fixtures retain their recorded status.',{team_id:z.string().max(100).optional(),date_from:z.iso.date().optional(),date_to:z.iso.date().optional()}],
        ['get_results','results','Completed results, penalties and review status from Match Center.',{team_id:z.string().max(100).optional(),date_from:z.iso.date().optional(),date_to:z.iso.date().optional()}],
        ['get_standings','standings','Shared standings, including sport points, stage and group. Preserves configured ranking and points adjustments.',{group_name:z.string().max(100).optional(),stage_id:z.string().max(100).optional()}],
        ['get_players','players','Tournament player registrations with canonical profile/person IDs. No contacts or account data.',{team_id:z.string().max(100).optional()}],
        ['get_clubs','clubs','Participating teams and their canonical club IDs. A team without club_id is a tournament team, not a canonical club.',{}],
        ['get_top_scorers','scorers','Goal leaderboard from unified season statistics with source attribution. Goals apply to sports that record goals.',{team_id:z.string().max(100).optional()}],
        ['get_assist_leaders','assists','Assist leaderboard from unified season statistics, where recorded.',{team_id:z.string().max(100).optional()}],
        ['get_card_leaders','cards','Yellow or red card leaderboard from unified season statistics, where recorded.',{card_type:z.enum(['yellow','red']).default('yellow'),team_id:z.string().max(100).optional()}],
        ['get_match_events','events','Recorded match timeline with period, time and event value. Public requests exclude private and disputed events.',{match_id:z.string().min(1).max(100)}],
        ['get_competition_statistics','statistics','Shared recorded player totals and match counts. Includes data sources and limitations; does not invent missing sport-specific metrics.',{}],
        ['get_sport_engine_results','sport_results','Sport engine fixtures or verified results, including set/period scores, timed performances and points leaderboards where recorded. Tournament-bound engines only. Participant IDs are engine identities, not assumed player profile IDs.',{event_status:z.enum(['fixtures','results']).default('results')}],
        ['get_games_competition_data','games','Games fixtures, verified results with recorded set/unit scores, or athlete sport entries linked to this competition and season. Returns canonical profile/person references without DOB, student numbers, health information or contacts. Read mirror warnings before combining with Match Center.',{games_kind:z.enum(['fixtures','results','athletes']).default('results')}],
        ['get_basketball_player_statistics','basketball','Recorded basketball points, rebounds, assists, steals, blocks and shooting statistics from the shared basketball player-stat source across all tournaments. Returns canonical identities where linked.',{team_id:z.string().max(100).optional()}],
      ] as const;
      for (const [name,kind,description,extra] of definitions) {
        server.registerTool(name,{
          title:name.replaceAll('_',' '),
          description:`${description} Select competition_id or competition_slug. Defaults to the competition current season; pass season_id or tournament_id for history. Results are live reads, paginated, and subject to account access.`,
          inputSchema:z.object({...scopeFields,...extra}).refine(a=>Boolean(a.competition_id)!==Boolean(a.competition_slug),{message:'Provide exactly one competition_id or competition_slug.'}),
          annotations:{readOnlyHint:true,destructiveHint:false,openWorldHint:false},
        },async args=>{
          try {
            const data=await readCompetition(supabase,kind,args);
            return {content:[{type:'text',text:JSON.stringify(data)}]};
          } catch(error) {
            return {isError:true,content:[{type:'text',text:error instanceof Error?error.message:'Unable to read this scope.'}]};
          }
        });
      }

      server.registerTool('get_me', {
        title: 'My SKOR Africa account',
        description: 'Return the signed-in SKOR Africa identity and its current role assignments.',
        inputSchema: z.object({}),
        annotations: { readOnlyHint: true },
      }, async () => {
        const { data, error } = await supabase.auth.getUser();
        if (error || !data.user) return { isError: true, content: [{ type: 'text', text: 'Account authentication failed.' }] };
        const { data: context, error: contextError } = await supabase.rpc('get_my_access_contexts');
        if (contextError) return { isError: true, content: [{ type: 'text', text: contextError.message }] };
        const { data: competitions, error: competitionsError } = await supabase.rpc('plugin_my_competitions', { p_limit: 100 });
        if (competitionsError) return { isError: true, content: [{ type: 'text', text: competitionsError.message }] };
        return { content: [{ type: 'text', text: JSON.stringify({ id: data.user.id, email: data.user.email, access: context, competitions }) }] };
      });

      server.registerTool('list_my_competitions', {
        title: 'My SKOR Africa competitions',
        description: 'List competitions assigned to the signed-in account through ownership, competition access, an institution office, club role or match assignment. Returns current allowed actions.',
        inputSchema: z.object({ limit: z.number().int().min(1).max(100).default(30) }),
        annotations: { readOnlyHint: true },
      }, async ({ limit }) => {
        const { data, error } = await supabase.rpc('plugin_my_competitions', { p_limit: limit });
        if (error) return { isError: true, content: [{ type: 'text', text: error.message }] };
        return { content: [{ type: 'text', text: JSON.stringify(data ?? []) }] };
      });

      server.registerTool('get_competition', {
        title: 'Get an assigned competition',
        description: 'Get one competition and the signed-in account\'s allowed actions. Returns no private assignment if this account has no active relationship.',
        inputSchema: z.object({ competition_id: z.string().min(1).max(100) }),
        annotations: { readOnlyHint: true },
      }, async ({ competition_id }) => {
        const { data, error } = await supabase.rpc('plugin_competition_access', { p_competition_id: competition_id });
        if (error) return { isError: true, content: [{ type: 'text', text: error.message }] };
        if (!data) return { isError: true, content: [{ type: 'text', text: 'No active assignment for this competition.' }] };
        return { content: [{ type: 'text', text: JSON.stringify(data) }] };
      });
      return server;
    });
    return handler.fetch(request);
  },
));
