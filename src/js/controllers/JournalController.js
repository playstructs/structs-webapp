import {AbstractController} from "../framework/AbstractController";
import {JournalIndexViewModel} from "../view_models/journal/JournalIndexViewModel";
import {JournalListViewModel} from "../view_models/journal/JournalListViewModel";
import {JournalEntryViewModel} from "../view_models/journal/JournalEntryViewModel";
import {JournalObjectivesViewModel} from "../view_models/journal/JournalObjectivesViewModel";
import {JOURNAL_LISTS} from "../journal/JournalManifest";
import {FEATURE_FLAGS} from "../constants/FeatureFlags";

/**
 * The Journal tab: the Codex and How to Play (Figma Journal Menu 12747:566451).
 */
export class JournalController extends AbstractController {

  /**
   * @param {GameState} gameState
   * @param {ObjectiveServices} services
   */
  constructor(gameState, services) {
    super('Journal', gameState);
    this.services = services;
  }

  index() {
    new JournalIndexViewModel(this.services).render();
  }

  /**
   * @param {{list: string}} options a JOURNAL_LISTS value
   */
  list(options = {}) {
    const list = Object.values(JOURNAL_LISTS).includes(options.list) ? options.list : JOURNAL_LISTS.CODEX;
    new JournalListViewModel(this.services, list).render();
  }

  /**
   * @param {{id: string}} options
   */
  entry(options = {}) {
    new JournalEntryViewModel(this.gameState, this.services, options.id).render();
  }

  /** Completed Performance Review objectives; the Journal index with objectives off. */
  objectives() {
    if (!FEATURE_FLAGS.OBJECTIVES) {
      this.index();
      return;
    }
    new JournalObjectivesViewModel(this.services).render();
  }
}
