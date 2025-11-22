import validator from 'validator';
import CryptoJS from 'crypto-js';

const ENCRYPTION_KEY = 'manga-translator-pro-secure-key-2024';

export class SecurityService {
  validateUrl(url) {
    try {
      if (!url || typeof url !== 'string') {
        return { valid: false, error: 'Invalid URL format' };
      }

      if (!validator.isURL(url, { 
        protocols: ['http', 'https'],
        require_protocol: true 
      })) {
        return { valid: false, error: 'Invalid URL format' };
      }

      const urlObj = new URL(url);
      if (urlObj.protocol !== 'http:' && urlObj.protocol !== 'https:') {
        return { valid: false, error: 'Only HTTP and HTTPS protocols are allowed' };
      }

      return { valid: true, url: url };
    } catch (error) {
      return { valid: false, error: 'URL validation failed' };
    }
  }

  sanitizeInput(input) {
    if (!input || typeof input !== 'string') {
      return '';
    }

    let sanitized = validator.escape(input);
    sanitized = sanitized.replace(/<script[^>]*>.*?<\/script>/gi, '');
    sanitized = sanitized.replace(/javascript:/gi, '');
    sanitized = sanitized.replace(/on\w+\s*=/gi, '');
    
    return sanitized;
  }

  encryptData(data) {
    try {
      const jsonString = JSON.stringify(data);
      const encrypted = CryptoJS.AES.encrypt(jsonString, ENCRYPTION_KEY).toString();
      return encrypted;
    } catch (error) {
      console.error('Encryption failed:', error);
      return null;
    }
  }

  decryptData(encryptedData) {
    try {
      const decrypted = CryptoJS.AES.decrypt(encryptedData, ENCRYPTION_KEY);
      const jsonString = decrypted.toString(CryptoJS.enc.Utf8);
      return JSON.parse(jsonString);
    } catch (error) {
      console.error('Decryption failed:', error);
      return null;
    }
  }

  rateLimiter() {
    const limits = new Map();
    const MAX_REQUESTS = 50;
    const TIME_WINDOW = 60000;

    return {
      checkLimit: (key) => {
        const now = Date.now();
        const userRequests = limits.get(key) || [];
        
        const recentRequests = userRequests.filter(time => now - time < TIME_WINDOW);
        
        if (recentRequests.length >= MAX_REQUESTS) {
          return { allowed: false, remaining: 0, resetIn: TIME_WINDOW - (now - recentRequests[0]) };
        }
        
        recentRequests.push(now);
        limits.set(key, recentRequests);
        
        return { allowed: true, remaining: MAX_REQUESTS - recentRequests.length, resetIn: TIME_WINDOW };
      },
      
      reset: (key) => {
        limits.delete(key);
      }
    };
  }

  validateChapterData(data) {
    if (!data || typeof data !== 'object') {
      return { valid: false, error: 'Invalid chapter data' };
    }

    if (!data.title || typeof data.title !== 'string') {
      return { valid: false, error: 'Invalid chapter title' };
    }

    if (!data.link || typeof data.link !== 'string') {
      return { valid: false, error: 'Invalid chapter link' };
    }

    const urlValidation = this.validateUrl(data.link);
    if (!urlValidation.valid) {
      return { valid: false, error: 'Invalid chapter URL' };
    }

    return { 
      valid: true, 
      data: {
        title: this.sanitizeInput(data.title),
        link: urlValidation.url
      }
    };
  }

  preventInfiniteLoop(func, maxIterations = 1000, timeout = 30000) {
    return new Promise((resolve, reject) => {
      let iterations = 0;
      const timeoutId = setTimeout(() => {
        reject(new Error(`Function timeout after ${timeout}ms`));
      }, timeout);

      const wrappedFunc = (...args) => {
        iterations++;
        if (iterations > maxIterations) {
          clearTimeout(timeoutId);
          reject(new Error(`Maximum iterations (${maxIterations}) exceeded`));
          return;
        }
        
        try {
          const result = func(...args);
          clearTimeout(timeoutId);
          resolve(result);
        } catch (error) {
          clearTimeout(timeoutId);
          reject(error);
        }
      };

      wrappedFunc();
    });
  }
}

export default new SecurityService();
