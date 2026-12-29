import {AbstractViewModelComponent} from "../../../framework/AbstractViewModelComponent";
import {MenuPage} from "../../../framework/MenuPage";
import {EVENTS} from "../../../constants/Events";
import {PRODUCTION_MENUS} from "../../../constants/ProductionConstants";
import {NumberFormatter} from "../../../util/NumberFormatter";

const MINUTE_MS = 60000;

/**
 * The Extractor and Refinery menus: the daily steps of the player's own rig,
 * with whatever the current one is waiting for.
 */
export class ProductionOffcanvas extends AbstractViewModelComponent {

  /**
   * @param {GameState} gameState
   * @param {TaskManager} taskManager
   * @param {string} structId
   * @param {string} category see ORE_TASK_TYPES
   * @param {{getStruct: function(): Struct|null, canActivate: function(): boolean, isActivating: function(): boolean, activate: function(): void}} rig
   */
  constructor(gameState, taskManager, structId, category, rig) {
    super(gameState);
    this.taskManager = taskManager;
    this.structId = structId;
    this.category = category;
    this.rig = rig;
    this.menu = PRODUCTION_MENUS[category];
    this.numberFormatter = new NumberFormatter();
    this.startBtnId = 'productionStartBtn';
    this.html = '';
    /** The step last seen being worked on, so its bar stays up while the proof settles. */
    this.workedStep = null;
  }

  /**
   * @return {Production|null}
   */
  getProduction() {
    return this.gameState.production.find(production => production.struct_id === this.structId) ?? null;
  }

  /**
   * @return {TaskState|null}
   */
  getTask() {
    return this.taskManager.getProcessByStructIdAndType(this.structId, this.category)?.state ?? null;
  }

  /**
   * @param {number} ms
   * @return {string} at least a minute, since a shorter time formats to nothing
   */
  formatTime(ms) {
    return this.numberFormatter.formatMilliseconds(Math.max(Math.ceil(ms / MINUTE_MS), 1) * MINUTE_MS);
  }

  /**
   * @param {Production} production
   * @return {string} the Daily Reset in the game's Eastern time, e.g. "7PM ET"
   */
  static formatResetHour(production) {
    const hour = new Intl.DateTimeFormat('en-US', {hour: 'numeric', timeZone: 'America/New_York'})
      .format(new Date(production.getResetTime()));
    return `${hour.replace(/\s/g, '')} ET`;
  }

  /**
   * @param {Production} production
   * @param {string} tip
   * @return {string}
   */
  renderTimeRemaining(production, tip) {
    return `
      <div class="production-time">
        <span class="sui-text-label">Time remaining: ${this.formatTime(production.getResetTime() - this.gameState.getChainTime())}</span>
        <a
          class="production-tip"
          href="javascript: void(0)"
          data-sui-tooltip="${tip} Daily Reset (${ProductionOffcanvas.formatResetHour(production)})."
        ><i class="sui-icon-sm icon-tip sui-text-secondary"></i></a>
      </div>
    `;
  }

  /**
   * @param {string} icon
   * @param {string} text
   * @return {string}
   */
  renderAlert(icon, text) {
    return `
      <div class="sui-message-inline-alert">
        <i class="sui-icon-md ${icon} sui-text-warning"></i>
        <div class="sui-message-inline-alert-text sui-text-paragraph">${text}</div>
      </div>
    `;
  }

  /**
   * @param {string} contents
   * @param {string} [modifier]
   * @return {string}
   */
  renderJob(contents, modifier = '') {
    return `<div class="production-job ${modifier}">${contents}</div>`;
  }

  /**
   * @return {string}
   */
  renderLoading() {
    return this.renderJob(
      '<img src="/img/loading-3-dots.gif" class="loading-3-dots" alt="3 dots loading animation"/>',
      'production-loading'
    );
  }

  /**
   * @param {Production} production
   * @return {string}
   */
  renderCooldown(production) {
    return this.renderJob(`
      ${this.renderAlert('icon-in-progress', 'Equipment on Cooldown')}
      ${this.renderTimeRemaining(production, 'Struct will become available after')}
    `);
  }

  /**
   * @param {Production} production
   * @param {object} step
   * @param {TaskState|null} task null once the proof has been handed over
   * @return {string}
   */
  renderWorking(production, step, task) {
    const held = task?.isCompleted() && task.isSubmissionHeld();
    const heldFor = production.submission_blocker === 'under_raid' ? 'On hold: under raid' : 'On hold: no Ore';
    const percent = task ? this.taskManager.getProcessPercentCompleteEstimate(task.getPID()) : 1;
    const time = task && !task.isCompleted()
      ? this.formatTime(this.taskManager.getProcessTimeRemainingEstimate(task.getPID()))
      : '';
    return this.renderJob(`
      <div class="production-status">
        <span class="sui-text-label">${held ? heldFor : step.working}</span>
        <span class="sui-text-label">${time}</span>
      </div>
      <div class="sui-action-bar-progress-bar-wrapper sui-mod-long">
        <div class="sui-action-bar-progress-bar">
          <div class="sui-action-bar-progress-bar-fill" style="width: ${Math.floor(percent * 100)}%"></div>
        </div>
      </div>
    `);
  }

  /**
   * @param {Production} production
   * @param {object} step
   * @return {string}
   */
  renderStart(production, step) {
    const disabled = this.rig.canActivate() ? '' : 'disabled';
    return this.renderJob(`
      <div class="sui-screen-btn-flex-wrapper">
        <button id="${this.startBtnId}" class="sui-screen-btn sui-mod-primary" ${disabled}>${step.start}</button>
      </div>
      ${production.progress_reset ? '' : this.renderTimeRemaining(production, 'Step must be completed before')}
    `);
  }

  /**
   * @param {Production|null} production
   * @return {string} the box under the current step
   */
  renderCurrentJob(production) {
    if (!production) {
      return this.renderLoading();
    }
    if (production.solved_today) {
      return this.renderCooldown(production);
    }

    const number = production.getCurrentStep();
    const step = this.menu.steps[number - 1];
    if (this.rig.getStruct()?.isOnline()) {
      const task = this.getTask();
      if (task && (task.iterations > 0 || task.isCompleted())) {
        this.workedStep = number;
      }
      return this.workedStep === number
        ? this.renderWorking(production, step, task)
        : this.renderLoading();
    }
    this.workedStep = null;
    // A rig still listed as under construction is newer than the last read.
    if (this.rig.isActivating() || ['active', 'building'].includes(production.activation_blocker)) {
      return this.renderLoading();
    }
    if (production.activation_blocker === 'no_ore') {
      return this.renderJob(this.renderAlert('icon-info', this.menu.noOre));
    }
    if (production.activation_blocker) {
      return this.renderJob(this.renderAlert('icon-info', `This ${this.menu.title} cannot be used`));
    }
    return this.renderStart(production, step);
  }

  /**
   * @return {string}
   */
  renderHTML() {
    const production = this.getProduction();
    const current = production?.getCurrentStep() ?? 1;
    const done = production?.getStepsDone() ?? 0;
    const struct = this.rig.getStruct();
    const wasReset = production?.progress_reset && !struct?.isOnline() && !this.rig.isActivating();

    const steps = this.menu.steps.map((step, index) => {
      const number = index + 1;
      let job = '';
      if (number <= done) {
        job = this.renderJob(`
          <div class="production-status">
            <span class="sui-text-label">${step.done}</span>
            <i class="sui-icon-md icon-success sui-text-primary"></i>
          </div>
        `);
      } else if (number === current) {
        job = this.renderCurrentJob(production);
      }
      return `
        <div class="production-step">
          <div class="sui-section-tag">${number}. ${step.name}</div>
          ${job}
        </div>
      `;
    });

    return `
      <div class="production-panel">
        ${wasReset ? this.renderAlert('icon-info', this.menu.idle) : ''}
        ${production?.run_complete ? this.renderCooldown(production) : ''}
        ${steps.join('')}
      </div>
    `;
  }

  /**
   * Redraws only when something changed, so a tooltip or a press on the button
   * survives the frequent hashing updates.
   */
  refresh() {
    const struct = this.rig.getStruct();
    if (!struct || struct.isDestroyed()) {
      MenuPage.sui.offcanvas.close();
      return;
    }
    const html = this.renderHTML();
    if (html !== this.html) {
      this.html = html;
      const scroller = MenuPage.sui.offcanvas.offcanvasElm.querySelector('.sui-page-body-screen');
      const scrollTop = scroller.scrollTop;
      MenuPage.sui.offcanvas.setContent(html);
      scroller.scrollTop = scrollTop;
      this.initPageCode();
    }
  }

  initPageCode() {
    // Replacing the content, by this or any other panel, aborts these.
    const options = {signal: MenuPage.sui.offcanvas.signal};
    document.getElementById(this.startBtnId)?.addEventListener('click', () => {
      this.rig.activate();
      this.refresh();
    }, options);
    for (const name of [
      EVENTS.PRODUCTION_CHANGED,
      EVENTS.BLOCK_HEIGHT_CHANGED,
      EVENTS.CHARGE_LEVEL_CHANGED,
      EVENTS.ENERGY_USAGE_CHANGED,
      EVENTS.REFRESH_ACTION_BAR,
      EVENTS.RENDER_STRUCT_HUD,
    ]) {
      window.addEventListener(name, () => this.refresh(), options);
    }
    window.addEventListener(EVENTS.TASK_WORKER_CHANGED, event => {
      if (event.state.object_id === this.structId) this.refresh();
    }, options);
  }

  render() {
    const offcanvas = MenuPage.sui.offcanvas;
    offcanvas.setPlacement('left');
    offcanvas.setTheme('player');
    offcanvas.setHeader(this.menu.title);
    this.html = this.renderHTML();
    offcanvas.setContent(this.html);
    offcanvas.open('objectives');
    this.initPageCode();
  }
}
