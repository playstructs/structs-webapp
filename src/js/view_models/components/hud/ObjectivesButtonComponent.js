import {AbstractViewModelComponent} from "../../../framework/AbstractViewModelComponent";

/**
 * The Objectives button in the top-left status bar (Figma 1319:323054): the
 * 12px Objectives icon drawn at 24px. It stays hidden until the objectives
 * panel exists to open, and is drawn already showing when this browser's saved
 * objective state says so, so the status bar doesn't grow as the map appears.
 */
export class ObjectivesButtonComponent extends AbstractViewModelComponent {

  static ELEMENT_ID = 'hud-objectives-btn';

  /** Kept so the button is drawn as last set, even before the HUD exists. */
  static visible = false;

  /**
   * @param {GameState} gameState
   */
  constructor(gameState) {
    super(gameState);
    /** @type {function(): void} */
    this.clickHandler = () => {};
  }

  /**
   * @param {boolean} visible
   */
  static setVisible(visible) {
    ObjectivesButtonComponent.visible = visible;
    document.getElementById(ObjectivesButtonComponent.ELEMENT_ID)?.classList.toggle('hidden', !visible);
  }

  initPageCode() {
    document.getElementById(ObjectivesButtonComponent.ELEMENT_ID)
      ?.addEventListener('click', () => this.clickHandler());
  }

  renderHTML() {
    return `
      <a
        id="${ObjectivesButtonComponent.ELEMENT_ID}"
        class="sui-resource hud-objectives-btn ${ObjectivesButtonComponent.visible ? '' : 'hidden'}"
        href="javascript: void(0)"
        aria-label="Objectives"
      >
        <i class="sui-icon sui-icon-objectives"></i>
      </a>
    `;
  }
}
