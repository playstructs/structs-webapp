import {MenuPage} from "../../../framework/MenuPage";
import {EVENTS} from "../../../constants/Events";
import {OBJECTIVES} from "../../../objectives/definitions/index";
import {progress} from "../../../objectives/conditions";
import {ProgressBarComponent} from "../ProgressBarComponent";
import {RichText} from "../../../util/RichText";
import {t} from "../../../i18n/Copy";
import {DialogueDirector} from "../../../objectives/DialogueDirector";
import {NotificationDialogue} from "../../../framework/NotificationDialogue";

/**
 * The Objectives panel (Figma Objective Menu 12790:588178): open objectives with
 * their progress, then completed ones until dismissed. Opened from the
 * Objectives button in the status bar.
 *
 * An objective is listed only once its dialogue has told the player of it.
 * Opened while a line of dialogue is showing, the panel covers the line and
 * leaves it there for when the panel closes.
 */
export class ObjectivesOffcanvas {

  /**
   * @param {GameState} gameState
   * @param {ObjectiveServices} services
   */
  constructor(gameState, services) {
    this.gameState = gameState;
    this.services = services;
  }

  /**
   * @param {object} state
   * @param {function(string): boolean} [isDisclosed] whether the player has been told of an objective
   * @return {{open: object[], completed: object[]}} definitions in panel order
   */
  static rows(state, isDisclosed = id => DialogueDirector.wasDisclosed(state, id)) {
    const entry = definition => state.o?.[definition.id];
    const listed = OBJECTIVES.filter(definition => isDisclosed(definition.id));
    const open = listed
      .filter(definition => entry(definition)?.a && !entry(definition).c)
      .sort((a, b) => entry(a).a - entry(b).a);
    const completed = listed
      .filter(definition => entry(definition)?.c && !entry(definition).d)
      .sort((a, b) => entry(a).c - entry(b).c);
    return {open, completed};
  }

  static count(value) {
    return String(value).padStart(2, '0');
  }

  renderOpenRowHTML(definition, state) {
    const {value, max} = progress(definition, {state, gameState: this.gameState, entry: state.o?.[definition.id]});
    return `
      <div class="objective-row">
        <p class="objective-text sui-text-paragraph">${RichText.render(t(definition.descriptionKey))}</p>
        <div class="objective-progress">
          <a
            class="objective-tip"
            href="javascript: void(0)"
            data-sui-cheatsheet="objective"
            data-objective-id="${definition.id}"
            aria-label="${RichText.escape(t('objectives.cheatsheet.title'))}"
          ><i class="sui-icon-sm icon-tip sui-text-secondary"></i></a>
          ${ProgressBarComponent.renderHTML(value, max, 'objective-progress-bar')}
          <span class="objective-count sui-text-label">${ObjectivesOffcanvas.count(value)}/${ObjectivesOffcanvas.count(max)}</span>
        </div>
      </div>
    `;
  }

  renderCompletedRowHTML(definition) {
    return `
      <div class="objective-row">
        <div class="objective-done">
          <i class="sui-icon-md icon-success sui-text-primary"></i>
          <p class="objective-text sui-text-paragraph">${RichText.render(t(definition.descriptionKey))}</p>
        </div>
        <div class="objective-dismiss-row">
          <a class="objective-dismiss" href="javascript: void(0)" data-objective-dismiss="${definition.id}">
            <span class="objective-dismiss-icon"><i class="sui-icon-sm icon-close sui-text-secondary"></i></span>
            <span class="sui-text-label">${RichText.escape(t('objectives.panel.dismiss'))}</span>
          </a>
        </div>
      </div>
    `;
  }

  renderHTML() {
    const state = this.services.store.getState();
    const {open, completed} = ObjectivesOffcanvas.rows(state, id => this.services.isDisclosed(id));
    if (open.length === 0 && completed.length === 0) {
      return `<div class="objectives-panel-empty sui-text-paragraph sui-text-hint">${RichText.escape(t('objectives.panel.empty'))}</div>`;
    }
    return `
      <div class="objectives-panel">
        <div class="sui-section-tag">${RichText.escape(t('objectives.category.performance-review'))}</div>
        ${open.map(definition => this.renderOpenRowHTML(definition, state)).join('')}
        ${completed.map(definition => this.renderCompletedRowHTML(definition)).join('')}
      </div>
    `;
  }

  initPageCode() {
    const offcanvas = MenuPage.sui.offcanvas;
    const signal = offcanvas.signal;

    offcanvas.offcanvasElm.querySelectorAll('[data-objective-dismiss]').forEach((button) => {
      button.addEventListener('click', () => {
        this.services.dismissObjective(button.dataset.objectiveDismiss);
      }, {signal});
    });

    // Keep the panel current while it is open; setContent() from anything else aborts this.
    window.addEventListener(EVENTS.OBJECTIVE_STATE_CHANGED, () => this.refresh(), {signal});

    // A dialogue line under the panel waits for it: a click there only closes the
    // panel, rather than also answering a line the player cannot fully see.
    document.getElementById(NotificationDialogue.dialoguePanelId)?.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      offcanvas.close();
    }, {capture: true, signal});
  }

  refresh() {
    MenuPage.sui.offcanvas.setContent(this.renderHTML());
    this.initPageCode();
  }

  render() {
    const offcanvas = MenuPage.sui.offcanvas;
    offcanvas.setPlacement('left');
    offcanvas.setTheme('player');
    offcanvas.setHeader(`<span class="objectives-panel-title">${RichText.escape(t('objectives.panel.title'))}</span>`);
    offcanvas.setContent(this.renderHTML());
    offcanvas.open('objectives');
    this.initPageCode();
  }
}
