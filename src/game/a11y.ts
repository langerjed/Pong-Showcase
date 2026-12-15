// ============================================================
//  Pong Showcase — screen reader announcements
//  The menus are drawn on a canvas, which screen readers cannot see,
//  so the page reads out what is on screen through a live region.
// ============================================================

import { GameState } from './types';

export interface MenuView {
  /** Index of the highlighted option. */
  selection: number;
  options: readonly string[];
  /** One line per option, read after its name. */
  descriptions?: readonly string[];
  /** The match format shown on the mode screen. */
  format?: string;
  /** The result line on the game over screen. */
  result?: string;
}

/** Canvas labels are in capitals for the look; read them as plain words. */
export function spoken(label: string) {
  const words = label.replace(/\s+-\s+/g, ', ').replace(/\s+/g, ' ').trim().toLowerCase()
    .replace(/\bvs\b/g, 'versus').replace(/\bcpu\b/g, 'CPU').replace(/\bp([12])\b/g, 'P$1');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** What a screen reader should hear for the current screen, or null during play (the commentary covers that). */
export function menuAnnouncement(state: GameState, view: MenuView): string | null {
  const position = () => {
    const i = Math.max(0, Math.min(view.options.length - 1, view.selection));
    const detail = view.descriptions?.[i] ? `: ${view.descriptions[i]}` : '';
    return `${spoken(view.options[i])}${detail}, ${i + 1} of ${view.options.length}.`;
  };
  switch (state) {
    case GameState.TITLE:
      return 'Pong Showcase tennis. Press Enter or tap to start.';
    case GameState.MODE_SELECT:
      return `Select mode. ${position()}${view.format ? ` Match: ${spoken(view.format)}.` : ''} Up and down to choose, left and right to change the match, Enter to confirm.`;
    case GameState.DIFFICULTY:
      return `Select difficulty. ${position()} Enter to confirm, Escape to go back.`;
    case GameState.PAUSED:
      return `Paused. ${position()} Enter to choose.`;
    case GameState.GAME_OVER:
      return `${view.result ? `${view.result} ` : ''}Press Enter to continue.`;
    default:
      return null;
  }
}
