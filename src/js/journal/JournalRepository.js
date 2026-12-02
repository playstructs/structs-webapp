import {locale} from "../i18n/Copy";

/**
 * Loads Journal content: the titles index and entry files under
 * /data/journal/<locale>/, falling back to English. Each file is fetched once.
 */
export class JournalRepository {

  static BASE_PATH = '/data/journal';

  /**
   * @param {object} [deps]
   * @param {Function} [deps.fetchFn]
   * @param {function(): string} [deps.localeFn]
   */
  constructor({fetchFn = globalThis.fetch?.bind(globalThis), localeFn = locale} = {}) {
    this.fetchFn = fetchFn;
    this.localeFn = localeFn;
    this.cache = new Map();
  }

  /** @return {Promise<{titles: Object<string, string>}>} */
  getIndex() {
    return this.load('index.json');
  }

  /**
   * @param {string} id
   * @return {Promise<string>} the entry's title, or its id if the index lacks it
   */
  async getTitle(id) {
    const index = await this.getIndex();
    return index.titles?.[id] ?? id;
  }

  /**
   * @param {string} id
   * @return {Promise<{id: string, title: string, blocks: object[]}>}
   */
  getEntry(id) {
    return this.load(`${id}.json`);
  }

  load(file) {
    const language = this.localeFn();
    const key = `${language}/${file}`;
    if (!this.cache.has(key)) {
      const request = this.fetchJson(`${JournalRepository.BASE_PATH}/${language}/${file}`)
        .catch((error) => {
          if (language === 'en') {
            throw error;
          }
          return this.fetchJson(`${JournalRepository.BASE_PATH}/en/${file}`);
        });
      // A failed load is retried next time rather than cached.
      request.catch(() => this.cache.delete(key));
      this.cache.set(key, request);
    }
    return this.cache.get(key);
  }

  async fetchJson(url) {
    // The files have no Cache-Control, so a browser could keep an old copy for
    // days after a content update; revalidating costs a 304 when nothing changed.
    const response = await this.fetchFn(url, {credentials: 'same-origin', cache: 'no-cache'});
    if (!response.ok) {
      throw new Error(`${url}: HTTP ${response.status}`);
    }
    return response.json();
  }
}
