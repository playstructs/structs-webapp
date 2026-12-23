import {Ticker} from "./Ticker";
import {MenuPageRouter} from "./MenuPageRouter";
import {NAV_ITEM_GROUPS, NavItemDTO} from "../dtos/NavItemDTO";
import {SUI} from "../sui/SUI";
import {EnergyUsageComponent} from "../view_models/components/EnergyUsageComponent";
import {AlphaOwnedComponent} from "../view_models/components/AlphaOwnedComponent";
import {MENU_PAGE_ROUTER_MODES} from "../constants/MenuPageRouterModes";
import {PLAYER_TYPES} from "../constants/PlayerTypes";
import {PLANET_CARD_QUESTIONS} from "../constants/PlanetCardTypes";

export class MenuPage {

  /** @type {GameState} */
  static gameState;

  /** @type {MapManager} */
  static mapManager;

  /* Element IDs Start */

  static pageLayoutId = 'menu-page-layout';

  static panelChunkId = 'menu-page-panel-chunk';

  static navId = 'menu-page-nav';

  static navItemsId = 'menu-page-nav-items';

  static navRightItemsId = 'menu-page-nav-right-items';

  static closeBtnId = 'menu-page-nav-close';

  static screenBodyId = 'menu-page-screen-body';

  static bodyId = 'menu-page-body-content';

  static dialoguePanelId = 'menu-page-dialogue';

  static dialogueIndicatorId = 'menu-page-dialogue-indicator';

  static dialogueIndicatorContentId = 'menu-page-dialogue-indicator-content';

  static dialogueScreenId = 'menu-page-dialogue-screen';

  static dialogueScreenContentId = 'menu-page-dialogue-screen-content';

  static dialogueBtnChunkBId = 'menu-page-dialogue-btn-chunk-b';

  static dialogueBtnAId = 'menu-page-dialogue-btn-a';

  static dialogueBtnBId = 'menu-page-dialogue-btn-b';

  static pageTemplateNavBtnId = 'menu-page-template-nav-btn';

  static resourceEnergyUsageId = 'menu-page-resource-energy-usage';

  static resourceAlphaOwnedId = 'menu-page-resource-alpha-owned';

  static pageTemplateContentId = 'menu-page-template-content';

  static navItemFleetId = 'nav-item-fleet';

  static navItemGuildId = 'nav-item-guild';

  static navItemJournalId = 'nav-item-journal';

  /** The Settings cog; it keeps the Account id, so the Account pages need no change. */
  static navItemAccountId = 'nav-item-Account';

  static loadingScreenId = 'loading-screen';

  /* Element IDs End */

  static router = new MenuPageRouter();

  static sui = new SUI();

  static menuNavItems = [
    new NavItemDTO(
      MenuPage.navItemFleetId,
      'FLEET',
      () => { MenuPage.router.goto('Fleet', 'index') }
    ),
    new NavItemDTO(
      MenuPage.navItemGuildId,
      'GUILD',
      () => { MenuPage.router.goto('Guild', 'index') }
    ),
    new NavItemDTO(
      MenuPage.navItemJournalId,
      'JOURNAL',
      () => { MenuPage.router.goto('Journal', 'index') }
    ),
    new NavItemDTO(
      MenuPage.navItemAccountId,
      '<i class="sui-icon sui-icon-settings"></i>',
      () => { MenuPage.router.goto('Account', 'index') },
      NAV_ITEM_GROUPS.RIGHT,
      'Settings',
      'ACCOUNT'
    )
  ];

  /* Dynamic Handlers Start */

  static dialogueBtnAHandler = () => {};

  static dialogueBtnBHandler = () => {};

  static pageTemplateNavBtnHandler = () => {};

  /* Dynamic Handlers End */

  /**
   * @param {NavItemDTO[]}items
   * @param {string|null} activeId the ID of the active nav item
   */
  static setNavItems(items, activeId = null) {

    const html = {[NAV_ITEM_GROUPS.LEFT]: '', [NAV_ITEM_GROUPS.RIGHT]: ''};
    const isPreviewMode = MenuPage.router.mode === MENU_PAGE_ROUTER_MODES.PREVIEW;
    let activeNavItemIndex = 0;

    for (let i = 0; i < items.length; i++) {
      let activeClass= '';

      if (activeId === items[i].id || (!activeId && i === 0)) {
        activeClass = 'sui-mod-active';
        activeNavItemIndex = i;
      }

      if (!isPreviewMode || activeClass) {
        // Preview mode shows only the active item, and has no handlers: an icon
        // there would be a lone dead button, so it shows as a tab (e.g. ACCOUNT
        // on another player's profile).
        const asTab = isPreviewMode && items[i].tabLabel;
        const group = items[i].group === NAV_ITEM_GROUPS.RIGHT && !asTab ? NAV_ITEM_GROUPS.RIGHT : NAV_ITEM_GROUPS.LEFT;
        const ariaLabel = items[i].ariaLabel && !asTab ? ` aria-label="${items[i].ariaLabel}"` : '';
        html[group] += `<a 
          id="${items[i].id}"
          class="sui-screen-nav-item ${activeClass}"
          href="javascript:void(0)"${ariaLabel}
        >${asTab ? items[i].tabLabel : items[i].label}</a>`;
      }
    }

    document.getElementById(MenuPage.navItemsId).innerHTML = html[NAV_ITEM_GROUPS.LEFT];
    const rightItems = document.getElementById(MenuPage.navRightItemsId);
    if (rightItems) {
      rightItems.innerHTML = html[NAV_ITEM_GROUPS.RIGHT];
    }

    for (let i = 0; !isPreviewMode && (i < items.length); i++) {
      document.getElementById(items[i].id).addEventListener('click', items[i].actionHandler);
    }
  }

  static disableCloseBtn() {
    document.getElementById(MenuPage.closeBtnId).classList.add('hidden');
  }

  static enableCloseBtn() {
    document.getElementById(MenuPage.closeBtnId).classList.remove('hidden');
  }

  static hideAndClearNav() {
    const navItems = [
      new NavItemDTO(
        'nav-item-structs',
        'Structs'
      )
    ];
    MenuPage.setNavItems(navItems, 'nav-item-structs');
    document.getElementById(MenuPage.navId).classList.add('hidden');
  }

  static showNav() {
    document.getElementById(MenuPage.navId).classList.remove('hidden');
  }

  static setBodyContent(content) {
    document.getElementById(MenuPage.bodyId).innerHTML = content;
  }

  static setDialogueIndicatorContent(content, useFadeAnimation = false) {
    const dialogueIndicatorContent = document.getElementById(MenuPage.dialogueIndicatorContentId);
    dialogueIndicatorContent.innerHTML = content;

    if (useFadeAnimation) {
      MenuPage.applyFadeInFadeOutAnimation(dialogueIndicatorContent);
    }
  }

  static applyFadeInFadeOutAnimation(element) {
    element.classList.add('fade-in-fade-out');
    element.addEventListener('animationend', () => {
      element.classList.remove('fade-in-fade-out');
    });
  }

  static setDialogueScreenContent(content, useFadeAnimation = false) {
    const dialogueScreenContent = document.getElementById(MenuPage.dialogueScreenContentId);
    dialogueScreenContent.innerHTML = content;

    if (useFadeAnimation) {
      MenuPage.applyFadeInFadeOutAnimation(dialogueScreenContent);
    }
  }

  static setDialogueScreenTheme(theme) {
    const dialogueScreen = document.getElementById(MenuPage.dialogueScreenId);
    dialogueScreen.classList.remove(...dialogueScreen.classList);
    dialogueScreen.classList.add('sui-screen-dialogue');
    dialogueScreen.classList.add(theme);
  }

  static setDialogueScreenThemeToNeutral() {
    MenuPage.setDialogueScreenTheme('sui-theme-neutral');
  }

  static setDialogueScreenThemeToEnemy() {
    MenuPage.setDialogueScreenTheme('sui-theme-enemy');
  }

  /**
   * Swap the icon on dialogue button A. Every navigation puts 'icon-okay' back.
   *
   * @param {string} iconClass
   */
  static setDialogueBtnAIcon(iconClass) {
    const dialogueBtnA = document.getElementById(MenuPage.dialogueBtnAId);
    if (dialogueBtnA) {
      dialogueBtnA.innerHTML = `<i class="sui-icon-md ${iconClass}"></i>`;
    }
  }

  static enableDialogueBtnA() {
    document.getElementById(MenuPage.dialogueBtnAId).classList.remove('hidden');
  }

  static disableDialogueBtnA() {
    document.getElementById(MenuPage.dialogueBtnAId).classList.add('hidden');
  }

  static enableDialogueBtnB() {
    document.getElementById(MenuPage.dialogueBtnChunkBId).classList.remove('hidden');
  }

  static disableDialogueBtnB() {
    document.getElementById(MenuPage.dialogueBtnChunkBId).classList.add('hidden');
  }

  static clearDialogueScreen() {
    document.getElementById(MenuPage.dialogueScreenContentId).innerHTML = '';
  }

  static clearDialogueBtnAHandler() {
    MenuPage.dialogueBtnAHandler = () => {};
  }

  static clearDialogueBtnBHandler() {
    MenuPage.dialogueBtnBHandler = () => {};
  }

  static clearPageTemplateNavBtnHandler() {
    MenuPage.pageTemplateNavBtnHandler = () => {};
  }

  static hideAndClearDialoguePanel() {
    document.getElementById(MenuPage.dialoguePanelId).classList.add('hidden');
    MenuPage.clearDialogueScreen();
    MenuPage.setDialogueScreenThemeToNeutral();
    MenuPage.clearDialogueBtnAHandler();
    MenuPage.clearDialogueBtnBHandler();
  }

  static showDialoguePanel() {
    document.getElementById(MenuPage.dialoguePanelId).classList.remove('hidden');
  }

  static closeBtnHandler() {
    document.getElementById(MenuPage.pageLayoutId).classList.add('hidden');
    Ticker.refresh();
  }

  static close() {
    MenuPage.mapManager.showActiveMap();
    console.log(MenuPage.gameState.activeMapContainerId)
    MenuPage.closeBtnHandler();
    // At startup the menu closes before any page has shown, and a reload restores the saved one.
    if (MenuPage.router.currentController) {
      MenuPage.resetToStart();
    }
  }

  /**
   * Send the menu back to its first page, the Fleet page, for the next time it opens. The Fleet
   * cards keep showing what is under way or just happened, but drop an unanswered question.
   */
  static resetToStart() {
    const router = MenuPage.router;
    const isOnStart = router.currentController === 'Fleet' && router.currentPage === 'index';
    const cards = Object.entries(isOnStart ? router.currentOptions : {})
      .filter(([, cardType]) => !PLANET_CARD_QUESTIONS.includes(cardType));
    router.reset('Fleet', 'index', Object.fromEntries(cards));
  }

  /**
   * Open the player's own menu, always on its first page. A page that finished loading or a
   * transfer that settled while the menu was closed may have moved it on since.
   */
  static openAtStart() {
    MenuPage.router.enableDefaultMode();
    MenuPage.resetToStart();
    MenuPage.router.goto('Fleet', 'index', MenuPage.router.currentOptions);
    MenuPage.open();
  }

  static open() {
    document.getElementById(MenuPage.pageLayoutId).classList.remove('hidden');
    Ticker.refresh();
  }

  static initCloseBtnListener() {
    document.getElementById(MenuPage.closeBtnId).addEventListener('click', MenuPage.close);
  }

  static initDialogueBtnAListener() {
    const dialogueBtnA = document.getElementById(MenuPage.dialogueBtnAId);
    dialogueBtnA.addEventListener('click', () => {
      MenuPage.dialogueBtnAHandler();
    });
  }

  static initDialogueBtnBListener() {
    const dialogueBtnB = document.getElementById(MenuPage.dialogueBtnBId);
    dialogueBtnB.addEventListener('click', () => {
      MenuPage.dialogueBtnBHandler();
    });
  }

  static initPageTemplateNavBtnListener() {
    const pageTemplateNavBtn = document.getElementById(MenuPage.pageTemplateNavBtnId);
    pageTemplateNavBtn.addEventListener('click', () => {
      MenuPage.pageTemplateNavBtnHandler();
    });
  }

  static initListeners() {
    MenuPage.router.beforeRender = () => MenuPage.setDialogueBtnAIcon('icon-okay');
    MenuPage.initCloseBtnListener();
    MenuPage.initDialogueBtnAListener();
    MenuPage.initDialogueBtnBListener();
  }

  static enablePageTemplate(
    activeNavItemId = null,
    showResources = true,
    useTransparentBackground = false,
    useCustomResources = false,
    customResourcesHTML = '',
    initCustomPageTemplateCode = () => {}
  ) {

    // Before login (e.g. Activate Device, Recover Account) there's no game behind
    // the menu: no tabs to open and nothing to close to.
    if (MenuPage.gameState?.keyPlayers[PLAYER_TYPES.PLAYER]?.player) {
      MenuPage.setNavItems(MenuPage.menuNavItems, activeNavItemId);
      MenuPage.enableCloseBtn();
    } else {
      MenuPage.setNavItems([new NavItemDTO('nav-item-structs', 'Structs')], 'nav-item-structs');
      MenuPage.disableCloseBtn();
    }

    let headerResourcesHTML = useCustomResources ? customResourcesHTML : '';
    let energyUsageComponent;
    let alphaOwnedComponent;
    const isPreviewMode = MenuPage.router.mode === MENU_PAGE_ROUTER_MODES.PREVIEW;

    showResources = !isPreviewMode && showResources;

    if (!useCustomResources && showResources) {

      energyUsageComponent = new EnergyUsageComponent(
        MenuPage.gameState,
        MenuPage.resourceEnergyUsageId
      );

      alphaOwnedComponent = new AlphaOwnedComponent(
        MenuPage.gameState,
        MenuPage.resourceAlphaOwnedId,
      );

      headerResourcesHTML = `
        <div class="sui-page-header-resources">
          ${energyUsageComponent.renderHTML()}
          ${alphaOwnedComponent.renderHTML()}
        </div>
      `;

    }

    const pageTemplate = `
      <div class="sui-page-body-screen-content">
  
        <!-- Page Header Start -->
  
        <div class="sui-page-header">
          <a id="${this.pageTemplateNavBtnId}" href="javascript: void(0)" class="sui-nav-btn">
            <i class="sui-icon-sm icon-chevron-left sui-text-secondary"></i>
            Member Roster
          </a>
  
          ${headerResourcesHTML}
        </div>
  
        <!-- Page Header End -->
  
        <div id="${this.pageTemplateContentId}" class="sui-screen-body">
  
          <!-- Content -->
  
        </div>
      </div>
    `;

    MenuPage.setBodyContent(pageTemplate);

    MenuPage.useOpaqueBackground();

    if (useTransparentBackground) {
      MenuPage.useTransparentBackground();
    }

    if (!useCustomResources && showResources) {
      energyUsageComponent.initPageCode();
      alphaOwnedComponent.initPageCode();
    }

    MenuPage.initPageTemplateNavBtnListener();

    initCustomPageTemplateCode();
  }

  static setPageTemplateHeaderBtn(label, showBackIcon = false, handler = () => {}) {
    if (MenuPage.router.mode === MENU_PAGE_ROUTER_MODES.PREVIEW) {
      showBackIcon = false;
      handler = () => {};
    }

    const backIcon = showBackIcon ? '<i class="sui-icon-sm icon-chevron-left sui-text-secondary"></i>' : '';
    document.getElementById(this.pageTemplateNavBtnId).innerHTML = `${backIcon} ${label}`;
    this.pageTemplateNavBtnHandler = handler;
  }

  static setPageTemplateContent(content) {
    document.getElementById(this.pageTemplateContentId).innerHTML = content;
  }

  /**
   * Scroll the page template back to the top. The scrolling container outlives
   * page renders, so a freshly rendered page otherwise keeps the old position.
   * The page behind the menu is the map's own scroller, so it is left alone.
   */
  static scrollPageTemplateToTop() {
    const scroller = document.getElementById(MenuPage.screenBodyId);
    if (scroller?.scrollTop > 0) {
      scroller.scrollTop = 0;
    }
  }

  /**
   * Run a synchronous redraw of the current page without moving the reader.
   *
   * @param {function(): void} redraw
   */
  static keepScroll(redraw) {
    const scroller = document.getElementById(MenuPage.screenBodyId);
    const scrollTop = scroller?.scrollTop ?? 0;
    redraw();
    if (scroller && scroller.scrollTop !== scrollTop) {
      scroller.scrollTop = scrollTop;
    }
  }

  static useTransparentBackground() {
    document.getElementById(this.screenBodyId).classList.add('hidden-background');
    document.getElementById(this.panelChunkId).classList.add('hidden-background');
  }

  static useOpaqueBackground() {
    document.getElementById(this.screenBodyId).classList.remove('hidden-background');
    document.getElementById(this.panelChunkId).classList.remove('hidden-background');
  }

  static hideLoadingScreen() {
    document.getElementById(MenuPage.loadingScreenId).classList.add('hidden');
    Ticker.refresh();
  }
}
