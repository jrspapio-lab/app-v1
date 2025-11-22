import React, { useState, useEffect } from 'react';
import { 
  View, 
  Text, 
  TextInput, 
  Button, 
  ScrollView, 
  ActivityIndicator, 
  Alert,
  TouchableOpacity,
  Image,
  StyleSheet,
  Switch,
  StatusBar
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as TaskManager from 'expo-task-manager';
import * as BackgroundFetch from 'expo-background-fetch';
import { MaterialIcons } from '@expo/vector-icons';

import downloadManager from './utils/downloadManager';
import translationService from './utils/translationService';
import ocrService from './utils/ocrService';
import aiAssistant from './utils/aiAssistant';
import securityService from './utils/security';

const STORAGE_KEY = '@manga_history';
const BACKGROUND_TASK = 'AUTO_DOWNLOAD_TRANSLATE';
const MANGA_SOURCES = [
  'https://baozi.com',
  'https://manganato.com',
  'https://manhuafast.com',
  'https://aquamanga.com'
];

export default function App() {
  const [url, setUrl] = useState('');
  const [chapters, setChapters] = useState([]);
  const [pages, setPages] = useState([]);
  const [loading, setLoading] = useState(false);
  const [history, setHistory] = useState([]);
  const [suggestions, setSuggestions] = useState([]);
  const [darkMode, setDarkMode] = useState(true);
  const [downloadProgress, setDownloadProgress] = useState(0);
  const [translatedTexts, setTranslatedTexts] = useState({});
  const [currentPage, setCurrentPage] = useState(0);
  const [cacheSize, setCacheSize] = useState(0);

  useEffect(() => {
    loadHistory();
    registerBackgroundTask();
    updateCacheSize();
  }, []);

  useEffect(() => {
    const allMangas = ['Baozi', 'Manganato', 'Manhuafast', 'AquaManga'];
    const unread = allMangas.filter(m => !history.includes(m));
    setSuggestions(unread);
  }, [history]);

  const loadHistory = async () => {
    try {
      const saved = await AsyncStorage.getItem(STORAGE_KEY);
      if (saved) {
        const decrypted = securityService.decryptData(saved);
        if (decrypted) {
          setHistory(decrypted);
        }
      }
    } catch (error) {
      console.error('Failed to load history:', error);
    }
  };

  const saveHistory = async (title) => {
    try {
      if (history.includes(title)) return;
      const updated = [...history, title];
      setHistory(updated);
      
      const encrypted = securityService.encryptData(updated);
      if (encrypted) {
        await AsyncStorage.setItem(STORAGE_KEY, encrypted);
      }
    } catch (error) {
      console.error('Failed to save history:', error);
    }
  };

  const fetchChapters = async () => {
    if (!url) {
      Alert.alert('Error', 'Please enter a manga series URL');
      return;
    }

    const validation = securityService.validateUrl(url);
    if (!validation.valid) {
      Alert.alert('Error', validation.error);
      return;
    }

    setLoading(true);
    try {
      const response = await fetch(validation.url);
      const html = await response.text();
      
      const chapterMatches = [...html.matchAll(/<a[^>]+href="([^"]+)"[^>]*>([^<]+)<\/a>/g)];
      const filtered = chapterMatches
        .map(m => ({ 
          link: m[1], 
          title: securityService.sanitizeInput(m[2]) 
        }))
        .filter(c => !history.includes(c.title))
        .slice(0, 50);
      
      const validated = filtered.filter(c => securityService.validateChapterData(c).valid);
      setChapters(validated);
      
      Alert.alert('Success', `Found ${validated.length} unread chapters`);
    } catch (error) {
      Alert.alert('Error', `Failed to fetch chapters: ${error.message}`);
    }
    setLoading(false);
  };

  const loadChapterPages = async (chapter) => {
    setLoading(true);
    setDownloadProgress(0);
    
    try {
      const response = await fetch(chapter.link);
      const html = await response.text();
      
      const imgUrls = [...html.matchAll(/<img[^>]+src="([^">]+)"/g)]
        .map(m => m[1])
        .filter(url => url.includes('jpg') || url.includes('png') || url.includes('jpeg'))
        .slice(0, 100);
      
      if (imgUrls.length === 0) {
        Alert.alert('Error', 'No images found in this chapter');
        setLoading(false);
        return;
      }

      setPages(imgUrls);

      const downloadResults = await downloadManager.downloadImages(imgUrls, (progress) => {
        setDownloadProgress((progress.completed / progress.total) * 100);
      });

      const successfulDownloads = downloadResults.filter(r => r.success);
      Alert.alert('Success', `Downloaded ${successfulDownloads.length}/${imgUrls.length} pages`);

      saveHistory(chapter.title);
      await downloadManager.autoClearCache();
      await updateCacheSize();
    } catch (error) {
      Alert.alert('Error', `Failed to load chapter: ${error.message}`);
    }
    
    setLoading(false);
    setDownloadProgress(0);
  };

  const translatePage = async (imageUrl, index) => {
    if (translatedTexts[index]) {
      Alert.alert('Translation', translatedTexts[index]);
      return;
    }

    setLoading(true);
    try {
      const filename = downloadManager.getFilenameFromUrl(imageUrl);
      const fileUri = await downloadManager.downloadImage(imageUrl, filename);
      
      const ocrResult = await ocrService.recognizeMultiLanguage(fileUri);
      
      if (!ocrResult.text || ocrResult.text.trim().length === 0) {
        Alert.alert('OCR Result', 'No text detected in this image');
        setLoading(false);
        return;
      }

      const translatedText = await translationService.translateText(
        ocrResult.text,
        ocrResult.language,
        'en'
      );

      setTranslatedTexts(prev => ({
        ...prev,
        [index]: translatedText
      }));

      Alert.alert(
        'Translation',
        `Original (${ocrResult.language}):\n${ocrResult.text}\n\nTranslation:\n${translatedText}`
      );
    } catch (error) {
      Alert.alert('Error', `Translation failed: ${error.message}`);
    }
    setLoading(false);
  };

  const downloadAllChapters = async () => {
    if (chapters.length === 0) {
      Alert.alert('Error', 'No chapters to download');
      return;
    }

    Alert.alert(
      'Confirm Download',
      `Download all ${chapters.length} chapters? This may take a while.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Download',
          onPress: async () => {
            setLoading(true);
            for (let i = 0; i < chapters.length; i++) {
              try {
                await loadChapterPages(chapters[i]);
              } catch (error) {
                console.error(`Failed to download chapter ${i}:`, error);
              }
            }
            setLoading(false);
            Alert.alert('Complete', 'All chapters downloaded!');
          }
        }
      ]
    );
  };

  const updateCacheSize = async () => {
    const size = await downloadManager.getCacheSize();
    setCacheSize(size);
  };

  const clearCache = async () => {
    Alert.alert(
      'Clear Cache',
      `Clear ${(cacheSize / 1024 / 1024).toFixed(2)} MB of cached data?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Clear',
          onPress: async () => {
            setLoading(true);
            await downloadManager.clearAllCache();
            await updateCacheSize();
            setPages([]);
            setTranslatedTexts({});
            setLoading(false);
            Alert.alert('Success', 'Cache cleared');
          }
        }
      ]
    );
  };

  const registerBackgroundTask = async () => {
    try {
      TaskManager.defineTask(BACKGROUND_TASK, async () => {
        console.log('Background task running...');
        try {
          for (const src of MANGA_SOURCES) {
            const response = await fetch(src);
            const html = await response.text();
            const chapterMatches = [...html.matchAll(/<a[^>]+href="([^"]+)"[^>]*>([^<]+)<\/a>/g)];
            const newChapters = chapterMatches
              .map(m => ({ link: m[1], title: securityService.sanitizeInput(m[2]) }))
              .filter(c => !history.includes(c.title))
              .slice(0, 5);

            for (const ch of newChapters) {
              await loadChapterPages(ch);
            }
          }
          return BackgroundFetch.BackgroundFetchResult.NewData;
        } catch (error) {
          console.log('Background task error:', error);
          return BackgroundFetch.BackgroundFetchResult.Failed;
        }
      });

      await BackgroundFetch.registerTaskAsync(BACKGROUND_TASK, {
        minimumInterval: 60 * 60,
        stopOnTerminate: false,
        startOnBoot: true,
      });
    } catch (error) {
      console.error('Failed to register background task:', error);
    }
  };

  const theme = darkMode ? styles.dark : styles.light;
  const textColor = darkMode ? '#fff' : '#000';

  return (
    <View style={[styles.container, theme]}>
      <StatusBar barStyle={darkMode ? 'light-content' : 'dark-content'} />
      
      <ScrollView style={styles.scrollView}>
        <View style={styles.header}>
          <MaterialIcons name="book" size={40} color={darkMode ? '#4a9eff' : '#007bff'} />
          <Text style={[styles.title, { color: textColor }]}>Manga Translator Pro</Text>
          
          <View style={styles.themeToggle}>
            <MaterialIcons name="wb-sunny" size={20} color={textColor} />
            <Switch value={darkMode} onValueChange={setDarkMode} />
            <MaterialIcons name="nights-stay" size={20} color={textColor} />
          </View>
        </View>

        <View style={styles.cacheInfo}>
          <Text style={[styles.cacheText, { color: textColor }]}>
            Cache: {(cacheSize / 1024 / 1024).toFixed(2)} MB
          </Text>
          <TouchableOpacity onPress={clearCache} style={styles.clearButton}>
            <MaterialIcons name="delete" size={20} color="#ff4444" />
          </TouchableOpacity>
        </View>

        <View style={styles.inputSection}>
          <Text style={[styles.label, { color: textColor }]}>Enter Manga Series URL:</Text>
          <TextInput
            value={url}
            onChangeText={setUrl}
            placeholder="https://manganato.com/..."
            placeholderTextColor={darkMode ? '#888' : '#aaa'}
            style={[styles.input, { color: textColor, borderColor: textColor }]}
          />
          
          <View style={styles.buttonRow}>
            <TouchableOpacity onPress={fetchChapters} style={styles.primaryButton}>
              <MaterialIcons name="search" size={20} color="#fff" />
              <Text style={styles.buttonText}>Fetch Chapters</Text>
            </TouchableOpacity>
            
            <TouchableOpacity onPress={downloadAllChapters} style={styles.secondaryButton}>
              <MaterialIcons name="cloud-download" size={20} color="#fff" />
              <Text style={styles.buttonText}>Download All</Text>
            </TouchableOpacity>
          </View>
        </View>

        {loading && (
          <View style={styles.loadingContainer}>
            <ActivityIndicator size="large" color={darkMode ? '#4a9eff' : '#007bff'} />
            {downloadProgress > 0 && (
              <Text style={[styles.progressText, { color: textColor }]}>
                {downloadProgress.toFixed(0)}%
              </Text>
            )}
          </View>
        )}

        {chapters.length > 0 && (
          <View style={styles.section}>
            <Text style={[styles.sectionTitle, { color: textColor }]}>
              Unread Chapters ({chapters.length})
            </Text>
            {chapters.slice(0, 20).map((ch, i) => (
              <TouchableOpacity
                key={i}
                onPress={() => loadChapterPages(ch)}
                style={styles.chapterButton}
              >
                <MaterialIcons name="menu-book" size={20} color={darkMode ? '#4a9eff' : '#007bff'} />
                <Text style={[styles.chapterText, { color: textColor }]} numberOfLines={1}>
                  {ch.title}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        )}

        {pages.length > 0 && (
          <View style={styles.section}>
            <Text style={[styles.sectionTitle, { color: textColor }]}>
              Reading: Page {currentPage + 1} of {pages.length}
            </Text>
            
            <View style={styles.imageContainer}>
              <Image
                source={{ uri: pages[currentPage] }}
                style={styles.mangaImage}
                resizeMode="contain"
              />
              
              <View style={styles.imageControls}>
                <TouchableOpacity
                  onPress={() => setCurrentPage(Math.max(0, currentPage - 1))}
                  disabled={currentPage === 0}
                  style={[styles.navButton, currentPage === 0 && styles.disabledButton]}
                >
                  <MaterialIcons name="arrow-back" size={24} color="#fff" />
                </TouchableOpacity>
                
                <TouchableOpacity
                  onPress={() => translatePage(pages[currentPage], currentPage)}
                  style={styles.translateButton}
                >
                  <MaterialIcons name="translate" size={24} color="#fff" />
                  <Text style={styles.buttonText}>Translate</Text>
                </TouchableOpacity>
                
                <TouchableOpacity
                  onPress={() => setCurrentPage(Math.min(pages.length - 1, currentPage + 1))}
                  disabled={currentPage === pages.length - 1}
                  style={[styles.navButton, currentPage === pages.length - 1 && styles.disabledButton]}
                >
                  <MaterialIcons name="arrow-forward" size={24} color="#fff" />
                </TouchableOpacity>
              </View>

              {translatedTexts[currentPage] && (
                <View style={styles.translationBox}>
                  <Text style={styles.translationText}>{translatedTexts[currentPage]}</Text>
                </View>
              )}
            </View>
          </View>
        )}

        {suggestions.length > 0 && (
          <View style={styles.section}>
            <Text style={[styles.sectionTitle, { color: textColor }]}>
              <MaterialIcons name="recommend" size={20} color={darkMode ? '#4a9eff' : '#007bff'} />
              {' '}Suggestions
            </Text>
            {suggestions.map((s, idx) => (
              <Text key={idx} style={[styles.suggestionText, { color: textColor }]}>
                • {s}
              </Text>
            ))}
          </View>
        )}

        <View style={styles.footer}>
          <Text style={[styles.footerText, { color: textColor }]}>
            100% Free • No Subscriptions • Open Source
          </Text>
          <Text style={[styles.footerText, { color: textColor }]}>
            Powered by Free Translation APIs & AI
          </Text>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingTop: 40,
  },
  dark: {
    backgroundColor: '#1a1a2e',
  },
  light: {
    backgroundColor: '#f5f5f5',
  },
  scrollView: {
    flex: 1,
    padding: 16,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 20,
  },
  title: {
    fontSize: 24,
    fontWeight: 'bold',
    marginLeft: 10,
    flex: 1,
  },
  themeToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  cacheInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  cacheText: {
    fontSize: 14,
  },
  clearButton: {
    padding: 8,
  },
  inputSection: {
    marginBottom: 20,
  },
  label: {
    fontSize: 16,
    marginBottom: 8,
    fontWeight: '500',
  },
  input: {
    borderWidth: 1,
    padding: 12,
    borderRadius: 8,
    fontSize: 14,
    marginBottom: 12,
  },
  buttonRow: {
    flexDirection: 'row',
    gap: 10,
  },
  primaryButton: {
    flex: 1,
    backgroundColor: '#007bff',
    padding: 12,
    borderRadius: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  secondaryButton: {
    flex: 1,
    backgroundColor: '#28a745',
    padding: 12,
    borderRadius: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  buttonText: {
    color: '#fff',
    fontWeight: '600',
    fontSize: 14,
  },
  loadingContainer: {
    padding: 20,
    alignItems: 'center',
  },
  progressText: {
    marginTop: 10,
    fontSize: 16,
    fontWeight: 'bold',
  },
  section: {
    marginBottom: 24,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    marginBottom: 12,
  },
  chapterButton: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    backgroundColor: 'rgba(74, 158, 255, 0.1)',
    borderRadius: 8,
    marginBottom: 8,
    gap: 10,
  },
  chapterText: {
    fontSize: 14,
    flex: 1,
  },
  imageContainer: {
    marginBottom: 16,
  },
  mangaImage: {
    width: '100%',
    height: 400,
    backgroundColor: '#000',
    borderRadius: 8,
  },
  imageControls: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 12,
    gap: 10,
  },
  navButton: {
    backgroundColor: '#007bff',
    padding: 12,
    borderRadius: 8,
  },
  disabledButton: {
    backgroundColor: '#666',
    opacity: 0.5,
  },
  translateButton: {
    flex: 1,
    backgroundColor: '#ff6b6b',
    padding: 12,
    borderRadius: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  translationBox: {
    backgroundColor: 'rgba(255, 255, 255, 0.9)',
    padding: 12,
    borderRadius: 8,
    marginTop: 12,
  },
  translationText: {
    color: '#000',
    fontSize: 14,
  },
  suggestionText: {
    fontSize: 14,
    marginBottom: 6,
  },
  footer: {
    alignItems: 'center',
    paddingVertical: 20,
    marginTop: 20,
  },
  footerText: {
    fontSize: 12,
    marginBottom: 4,
  },
});
