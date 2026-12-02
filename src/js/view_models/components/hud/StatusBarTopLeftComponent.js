import {AbstractViewModelComponent} from "../../../framework/AbstractViewModelComponent";
import {ENERGY_USAGE_MODES, EnergyUsageComponent} from "../EnergyUsageComponent";
import {ObjectivesButtonComponent} from "./ObjectivesButtonComponent";

export class StatusBarTopLeftComponent extends AbstractViewModelComponent {

  /**
   * @param {GameState} gameState
   * @param {string} id
   */
  constructor(gameState, id) {
    super(gameState);
    this.id = id;
    this.energyUsageComponent = new EnergyUsageComponent(gameState, 'hud-energy-usage', ENERGY_USAGE_MODES.NET);
    this.objectivesButtonComponent = new ObjectivesButtonComponent(gameState);
  }


  initPageCode() {
    this.energyUsageComponent.initPageCode();
    this.objectivesButtonComponent.initPageCode();
  }

  renderHTML() {
    return `
      <div id="${this.id}" class="sui-status-bar-panel status-bar-panel-top-left">
        ${this.energyUsageComponent.renderHTML()}
        ${this.objectivesButtonComponent.renderHTML()}
      </div>
    `;
  }
}