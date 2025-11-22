import axios from 'axios';

const LIBRE_TRANSLATE_API = 'https://libretranslate.com/translate';
const MYMEMORY_API = 'https://api.mymemory.translated.net/get';

export class TranslationService {
  constructor() {
    this.cache = new Map();
  }

  async translateText(text, sourceLang = 'auto', targetLang = 'en') {
    if (!text || text.trim().length === 0) {
      return '';
    }

    const cacheKey = `${text}_${sourceLang}_${targetLang}`;
    if (this.cache.has(cacheKey)) {
      return this.cache.get(cacheKey);
    }

    try {
      const result = await this.translateWithLibreTranslate(text, sourceLang, targetLang);
      this.cache.set(cacheKey, result);
      return result;
    } catch (error) {
      console.log('LibreTranslate failed, trying MyMemory:', error.message);
      
      try {
        const result = await this.translateWithMyMemory(text, sourceLang, targetLang);
        this.cache.set(cacheKey, result);
        return result;
      } catch (fallbackError) {
        console.error('All translation services failed:', fallbackError);
        return text;
      }
    }
  }

  async translateWithLibreTranslate(text, sourceLang, targetLang) {
    try {
      const response = await axios.post(
        LIBRE_TRANSLATE_API,
        {
          q: text,
          source: sourceLang === 'auto' ? 'auto' : this.convertLangCode(sourceLang),
          target: this.convertLangCode(targetLang),
          format: 'text'
        },
        {
          headers: {
            'Content-Type': 'application/json'
          },
          timeout: 10000
        }
      );

      if (response.data && response.data.translatedText) {
        return response.data.translatedText;
      }
      
      throw new Error('Invalid response from LibreTranslate');
    } catch (error) {
      throw new Error(`LibreTranslate error: ${error.message}`);
    }
  }

  async translateWithMyMemory(text, sourceLang, targetLang) {
    try {
      const langPair = `${this.convertLangCode(sourceLang)}|${this.convertLangCode(targetLang)}`;
      
      const response = await axios.get(MYMEMORY_API, {
        params: {
          q: text,
          langpair: langPair
        },
        timeout: 10000
      });

      if (response.data && response.data.responseData && response.data.responseData.translatedText) {
        return response.data.responseData.translatedText;
      }
      
      throw new Error('Invalid response from MyMemory');
    } catch (error) {
      throw new Error(`MyMemory error: ${error.message}`);
    }
  }

  convertLangCode(code) {
    const langMap = {
      'auto': 'auto',
      'zh': 'zh',
      'ja': 'ja',
      'ko': 'ko',
      'en': 'en',
      'es': 'es',
      'fr': 'fr',
      'de': 'de',
      'it': 'it',
      'pt': 'pt',
      'ru': 'ru',
      'ar': 'ar'
    };
    
    return langMap[code] || 'en';
  }

  async translateBatch(texts, sourceLang = 'auto', targetLang = 'en') {
    const results = [];
    
    for (const text of texts) {
      try {
        const translation = await this.translateText(text, sourceLang, targetLang);
        results.push({ original: text, translated: translation, success: true });
      } catch (error) {
        results.push({ original: text, translated: text, success: false, error: error.message });
      }
    }
    
    return results;
  }

  clearCache() {
    this.cache.clear();
  }

  getCacheSize() {
    return this.cache.size;
  }
}

export default new TranslationService();
