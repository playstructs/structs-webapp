import {AbstractViewModel} from "../../framework/AbstractViewModel";
import {MenuPage} from "../../framework/MenuPage";
import {JOURNAL_ENTRIES, JOURNAL_LAYOUTS, JOURNAL_LISTS} from "../../journal/JournalManifest";
import {JournalState} from "../../journal/JournalState";
import {RichText} from "../../util/RichText";
import {StructStillBuilder} from "../../builders/StructStillBuilder";
import {t} from "../../i18n/Copy";

/**
 * One Journal entry (Figma Basic 12763:569486, How to Play 12806:878654, Unit
 * 12806:598513). Opening it marks it read.
 */
export class JournalEntryViewModel extends AbstractViewModel {

  /**
   * @param {GameState} gameState
   * @param {ObjectiveServices} services
   * @param {string} entryId
   */
  constructor(gameState, services, entryId) {
    super();
    this.gameState = gameState;
    this.services = services;
    this.entryId = entryId;
    this.entry = JOURNAL_ENTRIES.get(entryId) ?? null;
  }

  /**
   * Bold text in the site's warning colour, as playstructs.com/codex shows it;
   * [[names]] in the accent colour, as its italics.
   */
  static HIGHLIGHT_CLASS = 'sui-text-warning';

  /**
   * @param {string} text Journal markup, lines separated by \n
   * @return {string}
   */
  static textHTML(text) {
    return String(text)
      .split('\n')
      .map(line => RichText.render(line, {}, {highlightClass: JournalEntryViewModel.HIGHLIGHT_CLASS}))
      .join('<br>');
  }

  static renderBlockHTML(block) {
    switch (block.type) {
      case 'p':
        return `<p class="sui-text-paragraph">${JournalEntryViewModel.textHTML(block.text)}</p>`;
      case 'icon-row':
        return `
          <div class="${block.side === 'right' ? 'journal-icon-row journal-icon-row-right' : 'journal-icon-row'}">
            <span class="journal-icon-row-icon"><img src="${RichText.escape(block.icon)}" alt="" style="width: ${Number(block.width) || 32}px"></span>
            <p class="sui-text-paragraph">${JournalEntryViewModel.textHTML(block.text)}</p>
          </div>
        `;
      case 'image':
        return `<img class="${block.align === 'center' ? 'journal-image journal-image-center' : 'journal-image'}" src="${RichText.escape(block.src)}" alt="${RichText.escape(block.alt ?? '')}" style="width: ${Number(block.width) || 0}px">`;
      case 'spacer':
        // No height of its own: with the box's gap on each side it adds one blank line.
        return '<div class="journal-spacer" aria-hidden="true"></div>';
      default:
        return '';
    }
  }

  /**
   * @return {string} the struct's still, as the map draws it, or '' if unavailable
   */
  renderStructStillHTML() {
    try {
      const structType = this.gameState.structTypes.getStructType(this.entry.structType);
      return `<div class="journal-unit-still">${new StructStillBuilder(this.gameState).build(structType).renderHTML()}</div>`;
    } catch (error) {
      return '';
    }
  }

  renderUnitSubtitle() {
    const structType = this.gameState.structTypes?.getStructType(this.entry.structType);
    if (!structType) {
      return '';
    }
    const key = structType.category === 'planet' ? 'journal.subtitle.planetary-struct' : 'journal.subtitle.fleet-struct';
    return `<div class="journal-unit-subtitle sui-text-paragraph">${RichText.escape(t(key))}</div>`;
  }

  renderBoxHTML(tagKey, blocks) {
    if (blocks.length === 0) {
      return '';
    }
    const spacing = this.entry.list === JOURNAL_LISTS.HOWTO ? 'journal-box-howto' : 'journal-box-basic';
    return `
      <section class="journal-section">
        <div class="sui-section-tag">${RichText.escape(t(tagKey))}</div>
        <div class="journal-box ${spacing}">
          ${blocks.map(block => JournalEntryViewModel.renderBlockHTML(block)).join('')}
        </div>
      </section>
    `;
  }

  renderHTML(data) {
    const dataRows = data.blocks.filter(block => block.type === 'data').flatMap(block => block.rows ?? []);
    const bodyBlocks = data.blocks.filter(block => block.type !== 'data');
    const title = RichText.escape(data.title ?? this.entryId);

    const header = this.entry.layout === JOURNAL_LAYOUTS.UNIT
      ? `
        <div class="journal-unit-header">
          ${this.renderStructStillHTML()}
          <div class="journal-unit-titles">
            <h1 class="journal-entry-title">${title}</h1>
            ${this.renderUnitSubtitle()}
          </div>
        </div>
      `
      : `
        <div class="journal-entry-title-row">
          <i class="sui-icon sui-icon-md icon-document sui-text-secondary journal-row-icon"></i>
          <h1 class="journal-entry-title">${title}</h1>
        </div>
      `;

    const dataBox = dataRows.length === 0 ? '' : `
      <section class="journal-section">
        <div class="sui-section-tag">${RichText.escape(t('journal.data'))}</div>
        <div class="journal-data">
          ${dataRows.map(([label, value]) => `
            <div class="journal-data-row">
              <span class="journal-data-label sui-text-paragraph">${RichText.escape(label)}</span>
              <span class="journal-data-value sui-text-paragraph">${RichText.escape(value)}</span>
            </div>
          `).join('')}
        </div>
      </section>
    `;

    return `
      <div class="journal-entry">
        ${header}
        ${dataBox}
        ${this.renderBoxHTML('journal.details', bodyBlocks)}
      </div>
    `;
  }

  backToList() {
    MenuPage.router.goto('Journal', 'list', {list: this.entry?.list ?? JOURNAL_LISTS.CODEX});
  }

  async render() {
    if (!this.entry || !JournalState.canOpen(this.entryId, this.services.store.getState())) {
      MenuPage.router.goto('Journal', 'index', {}, {replace: true});
      return;
    }

    const signal = MenuPage.router.navigationSignal;
    let data;
    try {
      data = await this.services.journal.getEntry(this.entryId);
    } catch (error) {
      console.warn('[Journal] could not load entry', this.entryId, error);
      data = {title: this.entryId, blocks: []};
    }
    if (signal?.aborted) {
      return;
    }

    MenuPage.enablePageTemplate(MenuPage.navItemJournalId);
    MenuPage.setPageTemplateHeaderBtn(t('journal.entry'), true, () => this.backToList());
    MenuPage.setPageTemplateContent(this.renderHTML(data));
    MenuPage.hideAndClearDialoguePanel();
    MenuPage.scrollPageTemplateToTop();

    this.services.markRead(this.entryId);
  }
}
