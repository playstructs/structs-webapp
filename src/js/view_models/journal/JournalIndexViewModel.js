import {AbstractViewModel} from "../../framework/AbstractViewModel";
import {MenuPage} from "../../framework/MenuPage";
import {JOURNAL_LISTS} from "../../journal/JournalManifest";
import {JournalState} from "../../journal/JournalState";
import {RichText} from "../../util/RichText";
import {t} from "../../i18n/Copy";
import {FEATURE_FLAGS} from "../../constants/FeatureFlags";

/**
 * The Journal tab's first page (Figma Journal Menu 12747:566451): one row per
 * list, with its unread count.
 */
export class JournalIndexViewModel extends AbstractViewModel {

  /**
   * @param {ObjectiveServices} services
   */
  constructor(services) {
    super();
    this.services = services;
    this.rows = [
      {list: JOURNAL_LISTS.CODEX, labelKey: 'journal.codex', icon: 'journal-folder', buttonId: 'journal-index-codex'},
      {list: JOURNAL_LISTS.HOWTO, labelKey: 'journal.howto', icon: 'journal-how-to-play', buttonId: 'journal-index-howto'},
    ];
    this.performanceReviewRow = {list: null, labelKey: 'journal.performance-review', icon: 'journal-performance-review', buttonId: 'journal-index-performance-review'};
  }

  renderRowHTML(row, state) {
    const unread = row.list ? JournalState.unreadCount(row.list, state) : 0;
    const unreadHTML = unread > 0
      ? `<span class="journal-unread sui-text-label">${RichText.escape(t('journal.unread').replace('{n}', unread))}</span>`
      : '';

    return `
      <a id="${row.buttonId}" class="menu-index-btn journal-index-row" href="javascript: void(0)">
        <i class="sui-icon sui-icon-${row.icon} journal-index-icon"></i>
        <span class="journal-index-row-body">
          <span class="journal-index-label sui-text-label">
            ${RichText.escape(t(row.labelKey))}
            <span class="journal-chevron"><i class="sui-icon sui-icon-journal-chevron-right"></i></span>
          </span>
          ${unreadHTML}
        </span>
      </a>
    `;
  }

  initPageCode() {
    for (const row of this.visibleRows(this.services.store.getState())) {
      document.getElementById(row.buttonId).addEventListener('click', () => {
        if (row.list) {
          MenuPage.router.goto('Journal', 'list', {list: row.list});
        } else {
          MenuPage.router.goto('Journal', 'objectives');
        }
      });
    }
  }

  /**
   * The Performance Review row appears once an objective is completed (plan D13), and
   * never with objectives off (FEATURE_FLAGS.OBJECTIVES).
   *
   * @param {object} state
   * @param {boolean} [objectivesEnabled]
   */
  visibleRows(state, objectivesEnabled = FEATURE_FLAGS.OBJECTIVES) {
    const anyCompleted = Object.values(state.o ?? {}).some(entry => entry.c);
    return objectivesEnabled && anyCompleted ? [...this.rows, this.performanceReviewRow] : this.rows;
  }

  render() {
    const state = this.services.store.getState();

    MenuPage.enablePageTemplate(MenuPage.navItemJournalId);
    MenuPage.setPageTemplateHeaderBtn(t('journal.title'));
    MenuPage.setPageTemplateContent(`
      <div class="menu-index-layout journal-index">
        ${this.visibleRows(state).map(row => this.renderRowHTML(row, state)).join('')}
      </div>
    `);
    MenuPage.hideAndClearDialoguePanel();
    this.initPageCode();
  }
}
