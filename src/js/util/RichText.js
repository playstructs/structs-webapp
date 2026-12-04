/**
 * The small markup used by Performance Review dialogue, cheatsheets and Journal
 * entries. Text is HTML-escaped first, so only these forms produce markup:
 *
 *   **text**       neutral highlight (--text-neutral-primary): "Notice:", "New Objective:";
 *                  callers may give another class (the Journal uses --text-warning, as the site does)
 *   [[text]]       game term (--text-accent): "Planetary Structs"
 *   [[text|tip]]   game term with a press-and-hold tooltip: "[[Performance Review|Crippling productivity audit.]]";
 *                  the tip is plain text (no markup, no {var})
 *   {icon:name}    Structicons glyph:  <i class="sui-icon-sm icon-name">
 *   {icon:png:name} PNG icon:          <i class="sui-icon sui-icon-name">
 *   {var}          the escaped value of vars.var (e.g. {planet}); unknown names stay as written
 *   blank line     paragraph break, in renderParagraphs() only
 *
 * Highlighted words keep their case: the design does not uppercase them.
 */
export class RichText {

  /**
   * @param {string} text
   * @return {string}
   */
  static escape(text) {
    return String(text)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  /** Class of **text** unless the caller gives another. */
  static HIGHLIGHT_CLASS = 'sui-text-neutral-primary';

  /**
   * @param {string} text
   * @param {Object<string, *>} [vars]
   * @param {object} [options]
   * @param {string} [options.highlightClass] class for **text**
   * @return {string} HTML for one line or paragraph
   */
  static render(text, vars = {}, {highlightClass = RichText.HIGHLIGHT_CLASS} = {}) {
    return RichText.escape(text)
      .replace(/\*\*(.+?)\*\*/g, `<span class="${highlightClass}">$1</span>`)
      .replace(/\[\[(.+?)\]\]/g, (match, inner) => RichText.renderTerm(inner))
      .replace(/\{icon:png:([a-z0-9-]+)\}/g, '<i class="sui-icon sui-icon-$1 rich-text-icon"></i>')
      .replace(/\{icon:([a-z0-9-]+)\}/g, '<i class="sui-icon-sm icon-$1 rich-text-icon"></i>')
      // Last, so a value can never be read as markup.
      .replace(/\{([A-Za-z][A-Za-z0-9_]*)\}/g, (match, name) => (
        Object.prototype.hasOwnProperty.call(vars, name) ? RichText.escape(vars[name]) : match
      ));
  }

  /**
   * A game term, with its tooltip if it has one. The term sits in a span so the
   * accent colour wins over the link colour; the tooltip code also answers a
   * press on a link's child.
   *
   * @param {string} inner escaped "term" or "term|tip"
   * @return {string}
   */
  static renderTerm(inner) {
    const bar = inner.indexOf('|');
    if (bar === -1) {
      return `<span class="sui-text-accent">${inner}</span>`;
    }
    const term = `<span class="sui-text-accent">${inner.slice(0, bar)}</span>`;
    // The tooltip is shown with innerHTML from the decoded attribute, so the tip
    // is escaped once more to stay text; braces are encoded so {var} isn't read in it.
    const tip = RichText.escape(inner.slice(bar + 1)).replace(/\{/g, '&#123;').replace(/\}/g, '&#125;');
    return `<a class="rich-text-term" href="javascript: void(0)" data-sui-tooltip="${tip}">${term}</a>`;
  }

  /**
   * @param {string} text paragraphs separated by blank lines
   * @param {Object<string, *>} [vars]
   * @return {string} one <p> per paragraph
   */
  static renderParagraphs(text, vars = {}) {
    return String(text)
      .split(/\n\s*\n/)
      .map(paragraph => paragraph.trim())
      .filter(paragraph => paragraph !== '')
      .map(paragraph => `<p>${RichText.render(paragraph, vars)}</p>`)
      .join('');
  }
}
