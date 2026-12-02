export function gamesDestination(game) {
  if (!game?.slug) return null;
  if (['waug-2026','waug2026'].includes(game.slug)) return '/waug2026';
  return game.slug === 'gatig-2026' ? '/gatig' : `/games/${encodeURIComponent(game.slug)}`;
}
export function gameIsPublished(game) {
  return game?.is_public === true && !['draft','cancelled','canceled'].includes(String(game.status || '').toLowerCase());
}
export function gameResultIsPublic(event) {
  return ['completed','finished','ended','full_time'].includes(String(event.status || '').toLowerCase()) &&
    ['verified','official','approved','confirmed'].includes(String(event.verification_status || '').toLowerCase());
}
