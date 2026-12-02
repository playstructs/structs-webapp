export const NAV_ITEM_GROUPS = {
  LEFT: 'left',
  /** Beside the close button (the Settings cog in Figma Menu Nav 9161:124797). */
  RIGHT: 'right',
};

export class NavItemDTO {
  /**
   * @param {string} id
   * @param {string} label inserted as HTML, so it may be an icon
   * @param {Function} [actionHandler]
   * @param {string} [group] NAV_ITEM_GROUPS value
   * @param {string} [ariaLabel] for an item whose label is an icon
   */
  constructor(id, label, actionHandler = () => {}, group = NAV_ITEM_GROUPS.LEFT, ariaLabel = '') {
    this.id = id;
    this.label = label;
    this.actionHandler = actionHandler;
    this.group = group;
    this.ariaLabel = ariaLabel;
  }
}