import axios from 'axios';

const OCR_SPACE_API_KEY = 'K87899142388957';
const OCR_SPACE_URL = 'https://api.ocr.space/parse/image';

export class OCRService {
  constructor() {
    this.isNative = typeof navigator !== 'undefined' && navigator.product === 'ReactNative';
    this.workers = new Map();
  }

  async recognizeText(imageUri, language = 'eng') {
    if (this.isNative) {
      return this.recognizeTextWithOCRSpace(imageUri, language);
    }

    try {
      const { createWorker } = await import('tesseract.js');
      const worker = await createWorker(language, 1, {
        logger: m => console.log(m),
        errorHandler: err => console.error('OCR Error:', err)
      });

      const { data: { text, confidence } } = await worker.recognize(imageUri);
      await worker.terminate();
      
      return {
        text: text.trim(),
        confidence: confidence || 0,
        language
      };
    } catch (error) {
      console.error('Tesseract failed, trying OCR.space:', error);
      return this.recognizeTextWithOCRSpace(imageUri, language);
    }
  }

  async recognizeTextWithOCRSpace(imageUri, language = 'eng') {
    try {
      const langMap = {
        'eng': 'eng',
        'chi_sim': 'chs',
        'jpn': 'jpn',
        'kor': 'kor'
      };

      let imageData;
      let isUrl = imageUri.startsWith('http://') || imageUri.startsWith('https://');

      if (!isUrl && this.isNative) {
        const FileSystem = await import('expo-file-system');
        const base64 = await FileSystem.readAsStringAsync(imageUri, {
          encoding: FileSystem.EncodingType.Base64
        });
        imageData = `data:image/jpeg;base64,${base64}`;
      } else {
        imageData = imageUri;
      }

      const formData = new FormData();
      formData.append('apikey', OCR_SPACE_API_KEY);
      formData.append('language', langMap[language] || 'eng');
      formData.append('isOverlayRequired', 'false');
      
      if (isUrl) {
        formData.append('url', imageData);
      } else {
        formData.append('base64Image', imageData);
      }

      const response = await axios.post(OCR_SPACE_URL, formData, {
        headers: {
          'Content-Type': 'multipart/form-data'
        },
        timeout: 30000
      });

      if (response.data && response.data.ParsedResults && response.data.ParsedResults.length > 0) {
        const text = response.data.ParsedResults[0].ParsedText || '';
        return {
          text: text.trim(),
          confidence: 90,
          language
        };
      }

      throw new Error('No text found in image');
    } catch (error) {
      console.error('OCR.space failed:', error);
      return {
        text: '',
        confidence: 0,
        language,
        error: `OCR failed: ${error.message}. Free OCR API may have rate limits.`
      };
    }
  }

  async recognizeMultiLanguage(imageUri, languages = ['eng', 'chi_sim', 'jpn', 'kor']) {
    const results = [];
    
    for (const lang of languages) {
      try {
        const result = await this.recognizeText(imageUri, lang);
        if (result.text.length > 0) {
          results.push(result);
        }
      } catch (error) {
        console.error(`Failed to recognize ${lang}:`, error);
      }
    }

    results.sort((a, b) => b.confidence - a.confidence);
    
    return results.length > 0 ? results[0] : { text: '', confidence: 0, language: 'unknown' };
  }

  async recognizeBatch(imageUris, language = 'eng') {
    const results = [];
    
    for (const uri of imageUris) {
      try {
        const result = await this.recognizeText(uri, language);
        results.push({ uri, ...result, success: true });
      } catch (error) {
        results.push({ uri, text: '', confidence: 0, success: false, error: error.message });
      }
    }
    
    return results;
  }

  async terminate() {
    if (!this.workers || this.workers.size === 0) {
      return;
    }
    
    for (const [lang, worker] of this.workers) {
      try {
        await worker.terminate();
      } catch (error) {
        console.error(`Failed to terminate worker for ${lang}:`, error);
      }
    }
    this.workers.clear();
  }

  detectLanguage(text) {
    const hasJapanese = /[\u3040-\u309F\u30A0-\u30FF]/.test(text);
    const hasChinese = /[\u4E00-\u9FFF]/.test(text);
    const hasKorean = /[\uAC00-\uD7AF]/.test(text);
    
    if (hasJapanese) return 'jpn';
    if (hasChinese) return 'chi_sim';
    if (hasKorean) return 'kor';
    return 'eng';
  }
}

export default new OCRService();
