/**
 * The menu progress bar (Figma Progress Bar 9173:131962): an 8px track with a
 * filled share. Distinct from the map's struct progress bar.
 */
export class ProgressBarComponent {

  /**
   * @param {number} value
   * @param {number} max
   * @return {number} the filled share as a whole percentage, 0-100
   */
  static percent(value, max) {
    if (!(max > 0) || !(value > 0)) {
      return 0;
    }
    return Math.min(100, Math.floor((value / max) * 100));
  }

  /**
   * @param {number} value
   * @param {number} max
   * @param {string} [className] extra classes for the track (e.g. a flex rule)
   * @return {string}
   */
  static renderHTML(value, max, className = '') {
    const percent = ProgressBarComponent.percent(value, max);
    const classes = ['sui-progress-bar', className].filter(Boolean).join(' ');

    return `<div class="${classes}" role="progressbar" aria-valuemin="0" aria-valuemax="${max}" aria-valuenow="${Math.min(value, max)}"><div class="sui-progress-bar-fill" style="width: ${percent}%"></div></div>`;
  }
}
