import React, { useState } from 'react';
import { Button } from '@/components/ui/button';
import PlayerEditDialog from '@/components/club/PlayerEditDialog';

// Edit one competition entry. While the squad is open the change applies at once;
// after organiser approval (`locked`) it becomes a change request.
export default function EditCompetitionPlayer({ player, onChanged, locked = false, pending = false }) {
  const [open, setOpen] = useState(false);
  return <>
    <Button size="sm" variant="outline" onClick={() => setOpen(true)}>{locked ? (pending ? 'Change pending' : 'Request change') : 'Edit entry'}</Button>
    {open && <PlayerEditDialog mode="competition" player={player} locked={locked} onClose={() => setOpen(false)} onSaved={onChanged} />}
  </>;
}
