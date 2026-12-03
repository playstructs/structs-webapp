import {AbstractViewModelComponent} from "../../framework/AbstractViewModelComponent";
import {EVENTS} from "../../constants/Events";
import {PLAYER_TYPES} from "../../constants/PlayerTypes";

export const ENERGY_USAGE_MODES = {
  /** "32/50": load over capacity, as the menu header shows it. */
  RATIO: 'ratio',
  /** "+7.63kw": capacity minus load, as the HUD status bar shows it (Figma 1319:323054). */
  NET: 'net',
};

export class EnergyUsageComponent extends AbstractViewModelComponent {

  /**
   * @param {GameState} gameState
   * @param {string} elementId
   * @param {string} [mode] ENERGY_USAGE_MODES value
   */
  constructor(gameState, elementId, mode = ENERGY_USAGE_MODES.RATIO) {
    super(gameState);
    this.elementId = elementId;
    this.mode = mode;
    this.textClassEnergyInsufficient = 'sui-text-warning';
    this.cheatsheetEnergySufficient = 'energy-supply-sufficient';
    this.cheatsheetEnergyInsufficient = 'energy-supply-insufficient';
    this.iconEnergySufficient = 'sui-icon-energy';
    this.iconEnergyInsufficient = 'sui-icon-energy-insufficient';

    this.energyUsageHandler = this.energyUsageHandler.bind(this);
  }

  /**
   * @return {string} e.g. "575w/7.25kw" with units in small type; formatter
   *   output only, so safe as HTML
   */
  getEnergyUsageHTML() {
    const player = this.gameState.keyPlayers[PLAYER_TYPES.PLAYER].player;
    const totalLoad = this.numberFormatter.formatPowerHTML(player ? player.getTotalLoad() : 0);
    const totalCapacity = this.numberFormatter.formatPowerHTML(player ? player.getTotalCapacity() : 0);

    // Two decimals at most; the cheatsheet shows the exact figures.
    return `${totalLoad}/${totalCapacity}`;
  }

  /**
   * @return {{value: string, unit: string}} e.g. {value: '+7.63', unit: 'kw'}
   */
  getNetEnergy() {
    const player = this.gameState.keyPlayers[PLAYER_TYPES.PLAYER].player;
    const net = player ? player.getTotalCapacity() - player.getTotalLoad() : 0;
    return this.numberFormatter.formatPower(net);
  }

  /**
   * @return {boolean}
   */
  isPlayerOverloaded() {
    const player = this.gameState.keyPlayers[PLAYER_TYPES.PLAYER].player;
    return !!player && player.isOverloaded();
  }

  /**
   * @param {HTMLElement} energyUsageLinkElm
   */
  renderEnergyUsage(energyUsageLinkElm) {
    const energyUsageNumbersElm = energyUsageLinkElm.querySelector('span');
    const energyUsageIconElm = energyUsageLinkElm.querySelector('i');
    const isOverloaded = this.isPlayerOverloaded();

    energyUsageLinkElm.dataset.suiCheatsheet = isOverloaded
      ? this.cheatsheetEnergyInsufficient
      : this.cheatsheetEnergySufficient;

    energyUsageNumbersElm.classList.toggle(this.textClassEnergyInsufficient, isOverloaded);
    energyUsageIconElm.classList.toggle(this.iconEnergyInsufficient, isOverloaded);
    energyUsageIconElm.classList.toggle(this.iconEnergySufficient, !isOverloaded);

    if (this.mode === ENERGY_USAGE_MODES.NET) {
      const {value, unit} = this.getNetEnergy();
      energyUsageNumbersElm.querySelector('.energy-usage-value').textContent = value;
      energyUsageNumbersElm.querySelector('.energy-usage-unit').textContent = unit;
    } else {
      energyUsageNumbersElm.innerHTML = this.getEnergyUsageHTML();
    }
  }

  energyUsageHandler(event) {
    if (event.playerType !== PLAYER_TYPES.PLAYER) {
      return;
    }

    const energyUsageLinkElm = document.getElementById(this.elementId);

    if (!energyUsageLinkElm) {
      window.removeEventListener(EVENTS.ENERGY_USAGE_CHANGED, this.energyUsageHandler);
      return;
    }

    this.renderEnergyUsage(energyUsageLinkElm);
  }

  initPageCode() {
    this.renderEnergyUsage(document.getElementById(this.elementId));

    window.addEventListener(EVENTS.ENERGY_USAGE_CHANGED, this.energyUsageHandler);
  }

  renderHTML() {
    let cheatsheet = this.cheatsheetEnergySufficient;
    let icon = this.iconEnergySufficient;
    let textClass = '';

    if (this.isPlayerOverloaded()) {
      cheatsheet = this.cheatsheetEnergyInsufficient;
      icon = this.iconEnergyInsufficient;
      textClass = this.textClassEnergyInsufficient;
    }

    if (this.mode === ENERGY_USAGE_MODES.NET) {
      // Figma puts the icon first here, and the unit in small type after the value.
      return `
        <a
          id="${this.elementId}"
          class="sui-resource"
          href="javascript: void(0)"
          data-sui-cheatsheet="${cheatsheet}"
        >
          <i class="sui-icon ${icon}"></i>
          <span class="energy-usage-net ${textClass}"><span class="energy-usage-value"></span><small class="energy-usage-unit"></small></span>
        </a>
      `;
    }

    return `
      <a 
        id="${this.elementId}"
        class="sui-resource"
        href="javascript: void(0)" 
        data-sui-cheatsheet="${cheatsheet}"
      >
        <span class="${textClass}"></span>
        <i class="sui-icon ${icon}"></i>
      </a>
    `;
  }
}