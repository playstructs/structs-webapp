import {escapeHtml} from "./HtmlEscape";

/**
 * Names an enemy for interpolation into an HTML template string.
 *
 * @param {KeyPlayer|null} enemy
 * @return {string} e.g. [TAG]Name (#1-123), or less when the enemy's details never loaded
 */
export function renderEnemyLabel(enemy) {
  if (!enemy?.id) {
    return 'the enemy';
  }

  // The ID is set before the player loads, so the record can still be the previous raider's.
  if (enemy.player?.id !== enemy.id) {
    return `PID# ${escapeHtml(enemy.id)}`;
  }

  const name = `${escapeHtml(enemy.getTag())}${escapeHtml(enemy.getUsername())}`;

  // Without a username, getUsername() already gives the player ID.
  return enemy.player.username
    ? `${name} (#${escapeHtml(enemy.id)})`
    : name;
}
