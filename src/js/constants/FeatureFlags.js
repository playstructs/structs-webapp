/**
 * Manually toggled feature switches. Flip a flag and rebuild to enable or hide a feature.
 */
export const FEATURE_FLAGS = Object.freeze({

  /**
   * Sector Blitz (sector control contests, a.k.a. influence contests).
   *
   * When false every contest change is hidden: the Fleet card, Event Rules, Sector Map,
   * Sector Leaderboards, the contest Scan variant and the contest alerts.
   * The FTL Jump screen shown after launching a fleet is not part of this flag.
   */
  SECTOR_BLITZ: true,

  /**
   * The Performance Review (objectives).
   *
   * When false the objectives are off entirely: no objective engine or history reads,
   * no dialogue (arrival briefing, intro, objective lines, Journal intro), no Objectives
   * button or panel, no Performance Review row in the Journal, no "Objectives Updated"
   * ticker lines, and no Field Generator deploy gate. Journal entries that only an
   * objective reward unlocks (all of How to Play, some Codex) are open from the start.
   * The Journal itself, a struct's first build unlocking its Codex entry, the ticker's
   * ore, Alpha and Deployed lines, the status bar and the menu are not part of this
   * flag, nor is the synced state that records which Journal entries were read.
   */
  OBJECTIVES: true,
});
