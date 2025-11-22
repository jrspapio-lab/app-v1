import * as FileSystem from 'expo-file-system';
import PQueue from 'p-queue';
import axios from 'axios';

const CACHE_DIR = FileSystem.cacheDirectory + 'manga/';
const MAX_CACHE_SIZE = 200 * 1024 * 1024;
const TARGET_CACHE_SIZE = 150 * 1024 * 1024;

class RateLimiter {
  constructor(maxRequests = 50, windowMs = 60000) {
    this.maxRequests = maxRequests;
    this.windowMs = windowMs;
    this.requests = [];
  }

  async checkLimit() {
    const now = Date.now();
    this.requests = this.requests.filter(time => now - time < this.windowMs);
    
    if (this.requests.length >= this.maxRequests) {
      const oldestRequest = this.requests[0];
      const waitTime = this.windowMs - (now - oldestRequest);
      console.log(`Rate limit reached, waiting ${waitTime}ms`);
      await new Promise(resolve => setTimeout(resolve, waitTime));
      return this.checkLimit();
    }
    
    this.requests.push(now);
    return true;
  }
}

export class DownloadManager {
  constructor() {
    this.queue = new PQueue({ concurrency: 10 });
    this.downloadProgress = {};
    this.rateLimiter = new RateLimiter(50, 60000);
    this.ensureCacheDir();
  }

  async ensureCacheDir() {
    try {
      const dirInfo = await FileSystem.getInfoAsync(CACHE_DIR);
      if (!dirInfo.exists) {
        await FileSystem.makeDirectoryAsync(CACHE_DIR, { intermediates: true });
      }
    } catch (error) {
      console.error('Failed to create cache directory:', error);
    }
  }

  async downloadImage(url, filename, onProgress) {
    const fileUri = CACHE_DIR + filename;
    
    try {
      const fileInfo = await FileSystem.getInfoAsync(fileUri);
      if (fileInfo.exists) {
        return fileUri;
      }

      await this.rateLimiter.checkLimit();

      const downloadResumable = FileSystem.createDownloadResumable(
        url,
        fileUri,
        {},
        (downloadProgress) => {
          const progress = downloadProgress.totalBytesWritten / downloadProgress.totalBytesExpectedToWrite;
          if (onProgress) onProgress(progress);
        }
      );

      const result = await downloadResumable.downloadAsync();
      return result.uri;
    } catch (error) {
      console.error(`Failed to download ${url}:`, error);
      throw error;
    }
  }

  async downloadImages(urls, onProgress) {
    const results = [];
    let completed = 0;

    for (const url of urls) {
      const filename = this.getFilenameFromUrl(url);
      
      const task = this.queue.add(async () => {
        try {
          const uri = await this.downloadImage(url, filename, (progress) => {
            if (onProgress) {
              onProgress({ url, progress, completed, total: urls.length });
            }
          });
          completed++;
          return { url, uri, success: true };
        } catch (error) {
          completed++;
          return { url, uri: null, success: false, error: error.message };
        }
      });

      results.push(task);
    }

    return Promise.all(results);
  }

  getFilenameFromUrl(url) {
    try {
      const urlParts = url.split('/');
      const filename = urlParts[urlParts.length - 1].split('?')[0];
      return filename || `image_${Date.now()}.jpg`;
    } catch {
      return `image_${Date.now()}.jpg`;
    }
  }

  async autoClearCache() {
    try {
      const files = await FileSystem.readDirectoryAsync(CACHE_DIR);
      let totalSize = 0;
      const fileInfos = [];

      for (const file of files) {
        try {
          const info = await FileSystem.getInfoAsync(CACHE_DIR + file);
          if (info.exists) {
            totalSize += info.size || 0;
            fileInfos.push({
              uri: CACHE_DIR + file,
              size: info.size || 0,
              modificationTime: info.modificationTime || 0
            });
          }
        } catch (error) {
          console.error(`Failed to get info for ${file}:`, error);
        }
      }

      if (totalSize > MAX_CACHE_SIZE) {
        fileInfos.sort((a, b) => a.modificationTime - b.modificationTime);
        
        let cleared = 0;
        for (const file of fileInfos) {
          try {
            await FileSystem.deleteAsync(file.uri);
            cleared += file.size;
            totalSize -= file.size;
            
            if (totalSize <= TARGET_CACHE_SIZE) break;
          } catch (error) {
            console.error(`Failed to delete ${file.uri}:`, error);
          }
        }
        
        console.log(`Cache cleared: ${(cleared / 1024 / 1024).toFixed(2)} MB freed`);
        return cleared;
      }
      
      return 0;
    } catch (error) {
      console.error('Cache cleanup failed:', error);
      return 0;
    }
  }

  async getCacheSize() {
    try {
      const files = await FileSystem.readDirectoryAsync(CACHE_DIR);
      let totalSize = 0;
      
      for (const file of files) {
        try {
          const info = await FileSystem.getInfoAsync(CACHE_DIR + file);
          if (info.exists) {
            totalSize += info.size || 0;
          }
        } catch (error) {
          console.error(`Failed to get size for ${file}:`, error);
        }
      }
      
      return totalSize;
    } catch (error) {
      console.error('Failed to get cache size:', error);
      return 0;
    }
  }

  async clearAllCache() {
    try {
      const files = await FileSystem.readDirectoryAsync(CACHE_DIR);
      for (const file of files) {
        await FileSystem.deleteAsync(CACHE_DIR + file);
      }
      return true;
    } catch (error) {
      console.error('Failed to clear all cache:', error);
      return false;
    }
  }
}

export default new DownloadManager();
