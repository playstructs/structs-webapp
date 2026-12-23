import {MENU_PAGE_ROUTER_MODES} from "../constants/MenuPageRouterModes";

export class MenuPageRouter {
  constructor() {
    this.controllers = new Map();

    this.currentController = null;
    this.currentPage = null;
    this.currentOptions = {};

    this.lastController = null;
    this.lastPage = null;
    this.lastOptions = {};

    this.mode = MENU_PAGE_ROUTER_MODES.DEFAULT;

    /**
     * Incremented on every navigation. Async work started during one navigation
     * can compare a snapshot of this value against the current one to detect
     * whether the user has since navigated away.
     */
    this.navigationId = 0;
    this.navigationController = new AbortController();

    /**
     * Called with (controllerName, pageName) on every navigation, before the page renders.
     *
     * @type {function(string, string): void}
     */
    this.onNavigate = () => {};

    /**
     * Called on every navigation just before the page renders, to put shared chrome back to its default.
     *
     * @type {function(): void}
     */
    this.beforeRender = () => {};

    /**
     * Pages that depend on in-flight async work or function-valued options
     * (which JSON serialization drops), so they cannot be restored after a reload.
     */
    this.nonRestorablePages = new Set([
      'Generic.menuWaiting',
      'Fleet.ftlJump'
    ]);
  }

  /**
   * @param {{controller: string, page: string}|null} menuPage
   * @return {boolean}
   */
  isRestorable(menuPage) {
    return !!menuPage
      && !this.nonRestorablePages.has(`${menuPage.controller}.${menuPage.page}`);
  }

  registerController(controller) {
    this.controllers.set(controller.name, controller);
  }

  get navigationSignal() {
    return this.navigationController.signal;
  }

  goto(controllerName, pageName, options = {}, {replace = false} = {}) {
    this.navigationController.abort();
    this.navigationController = new AbortController();
    this.navigationId++;

    if (this.mode !== MENU_PAGE_ROUTER_MODES.PREVIEW) {
      if (!(
        this.currentController === controllerName
        && this.currentPage === pageName
        && JSON.stringify(this.currentOptions) === JSON.stringify(options)
      )) {
        if (!replace) {
          this.lastController = this.currentController;
          this.lastPage = this.currentPage;
          this.lastOptions = this.currentOptions;
        }

        this.currentController = controllerName;
        this.currentPage = pageName;
        this.currentOptions = options;
      }

      this.save();
    }

    this.onNavigate(controllerName, pageName);
    this.beforeRender();

    this.controllers.get(controllerName)[pageName](options);
  }

  /** Keep the current and last page for a reload. */
  save() {
    localStorage.setItem("lastMenuPage", JSON.stringify({
      controller: this.lastController,
      page: this.lastPage,
      options: this.lastOptions
    }));
    localStorage.setItem("currentMenuPage", JSON.stringify({
      controller: this.currentController,
      page: this.currentPage,
      options: this.currentOptions
    }));
  }

  /**
   * Forget where the player was and record another page as the current one. Nothing is
   * rendered and nothing the old page started is stopped.
   *
   * @param {string} controllerName
   * @param {string} pageName
   * @param {object} options
   */
  reset(controllerName, pageName, options = {}) {
    if (this.mode === MENU_PAGE_ROUTER_MODES.PREVIEW) return;

    this.lastController = null;
    this.lastPage = null;
    this.lastOptions = {};
    this.currentController = controllerName;
    this.currentPage = pageName;
    this.currentOptions = options;
    this.save();
  }

  /**
   * Record new options for the page already showing, without rendering it again.
   *
   * @param {object} options
   */
  replaceOptions(options) {
    if (this.mode === MENU_PAGE_ROUTER_MODES.PREVIEW) return;

    this.currentOptions = options;
    this.save();
  }

  back() {
    this.goto(this.lastController, this.lastPage, this.lastOptions);
  }

  restore(defaultController, defaultPage, defaultOptions = {}) {
    const lastMenuPage = JSON.parse(localStorage.getItem("lastMenuPage"));
    const currentMenuPage = JSON.parse(localStorage.getItem("currentMenuPage"));

    if (!currentMenuPage || !lastMenuPage || !this.isRestorable(currentMenuPage)) {
      this.goto(defaultController, defaultPage, defaultOptions);
    } else {
      if (this.isRestorable(lastMenuPage)) {
        this.currentPage = lastMenuPage.page;
        this.currentController = lastMenuPage.controller;
        this.currentOptions = lastMenuPage.options;
      }

      this.goto(currentMenuPage.controller, currentMenuPage.page, currentMenuPage.options);
    }
  }

  enablePreviewMode() {
    this.mode = MENU_PAGE_ROUTER_MODES.PREVIEW;
  }

  enableDefaultMode() {
    this.mode = MENU_PAGE_ROUTER_MODES.DEFAULT;
  }

}
