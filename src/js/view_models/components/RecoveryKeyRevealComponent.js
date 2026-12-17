/**
 * The bordered box that hides a Recovery Key until the player asks to see it,
 * then shows its words with a button to copy them (and, if asked for, one to hide them again).
 */
export class RecoveryKeyRevealComponent {

  /** How long "Copied to Clipboard" stays up. */
  static COPIED_TOAST_MS = 2000;

  /**
   * @param {string} mnemonic
   * @param {function} onReveal called once the words are shown
   * @param {object} options
   * @param {string} options.copyLabel
   * @param {boolean} options.hideable adds a button that hides the words again
   * @param {string} options.actionsHtml buttons shown under the copy button once the words are shown
   */
  constructor(mnemonic, onReveal = () => {}, {copyLabel = 'Copy to Clipboard', hideable = false, actionsHtml = ''} = {}) {
    this.mnemonic = mnemonic;
    this.onReveal = onReveal;
    this.copyLabel = copyLabel;
    this.hideable = hideable;
    this.actionsHtml = actionsHtml;
    this.displayBtnId = 'display-recovery-key-btn';
    this.recoveryKeyId = 'recovery-key';
    this.copyGroupId = 'recovery-key-copy-group';
    this.copyBtnId = 'copy-recovery-key-btn';
    this.hideBtnId = 'hide-recovery-key-btn';
    this.copiedToastId = 'recovery-key-copied-toast';
    this.copiedToastTimer = null;
  }

  /**
   * @return {string}
   */
  renderWordsHTML() {
    return this.mnemonic.split(' ').map((word, i) => `
      <div class="recovery-key-word">
        <span class="sui-text-secondary">${i + 1}</span>
        <span class="mod-white">${word}</span>
      </div>
    `).join('');
  }

  /**
   * @return {string}
   */
  renderHTML() {
    return `
      <div class="common-group-col mod-border">
        <a id="${this.displayBtnId}" href="javascript: void(0);" class="sui-screen-btn sui-mod-secondary">
          <i class="sui-icon-md icon-key"></i>
          <span>Display Recovery Key</span>
        </a>
        <div id="${this.recoveryKeyId}" class="text-recovery-key hidden">
          ${this.renderWordsHTML()}
        </div>
        <div id="${this.copyGroupId}" class="recovery-key-copy-group hidden">
          <div id="${this.copiedToastId}" class="sui-tooltip recovery-key-copied-toast" role="status">Copied to Clipboard</div>
          <button id="${this.copyBtnId}" class="sui-screen-btn sui-mod-secondary" type="button">
            <i class="sui-icon-md icon-copy"></i>
            ${this.copyLabel}
          </button>
          ${this.hideable ? `
          <button id="${this.hideBtnId}" class="sui-screen-btn sui-mod-secondary" type="button">
            <i class="sui-icon-md icon-stealth"></i>
            Hide Recovery Key
          </button>
          ` : ''}
          ${this.actionsHtml}
        </div>
      </div>
    `;
  }

  showCopiedToast() {
    const toast = document.getElementById(this.copiedToastId);
    if (!toast) {
      return;
    }
    toast.classList.add('sui-mod-show');
    clearTimeout(this.copiedToastTimer);
    this.copiedToastTimer = setTimeout(() => {
      toast.classList.remove('sui-mod-show');
    }, RecoveryKeyRevealComponent.COPIED_TOAST_MS);
  }

  /**
   * @param {boolean} revealed
   */
  setRevealed(revealed) {
    document.getElementById(this.displayBtnId).classList.toggle('hidden', revealed);
    document.getElementById(this.recoveryKeyId).classList.toggle('hidden', !revealed);
    document.getElementById(this.copyGroupId).classList.toggle('hidden', !revealed);
  }

  initPageCode() {
    document.getElementById(this.displayBtnId).addEventListener('click', () => {
      this.setRevealed(true);
      this.onReveal();
    });

    if (this.hideable) {
      document.getElementById(this.hideBtnId).addEventListener('click', () => {
        this.setRevealed(false);
      });
    }

    document.getElementById(this.copyBtnId).addEventListener('click', async () => {
      if (!navigator.clipboard) {
        return;
      }
      try {
        await navigator.clipboard.writeText(this.mnemonic);
        this.showCopiedToast();
      } catch (error) {
        console.warn('[RecoveryKeyReveal] copy failed:', error);
      }
    });
  }
}
