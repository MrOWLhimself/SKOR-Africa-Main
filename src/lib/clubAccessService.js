import { supabase } from '@/lib/supabase';

async function rpc(name, params) {
  const { data, error } = await supabase.rpc(name, params);
  if (error) throw error;
  return data;
}

export const clubAccessService = {
  invite: ({ clubId, email, fullName, role }) => rpc('invite_club_staff', { p_club_id: clubId, p_email: email, p_full_name: fullName, p_role: role }),
  accept: invitationId => rpc('accept_my_club_invitation', { p_invitation_id: invitationId }),
  revoke: (clubId, roleId) => rpc('revoke_club_staff_access', { p_club_id: clubId, p_role_id: roleId }),
};
