import { useState, useEffect, useCallback } from 'react'
import type { ReaderSettings } from '../types/reader.types'

const SETTINGS_STORAGE_KEY = 'novamanga_reader_settings'
const LEGACY_SETTINGS_STORAGE_KEY = 'novamanga_novel_reader_settings'

const DEFAULT_SETTINGS: ReaderSettings = {
  theme: 'dark',
  fontFamily: 'serif',
  fontSize: 18,
  lineSpacing: 'normal',
  readingMode: 'flip',
  showComments: false,
  zenMode: false,
}

export function useReaderSettings() {
  const [settings, setSettings] = useState<ReaderSettings>(() => {
    try {
      const stored =
        localStorage.getItem(SETTINGS_STORAGE_KEY) ??
        localStorage.getItem(LEGACY_SETTINGS_STORAGE_KEY)
      if (stored) {
        const parsed = JSON.parse(stored) as Partial<ReaderSettings> & {
          contentWidth?: unknown
        }
        const savedSettings = { ...parsed }
        delete savedSettings.contentWidth
        return {
          ...DEFAULT_SETTINGS,
          ...savedSettings,
          readingMode: parsed.readingMode === 'page' ? 'page' : 'flip',
        }
      }
    } catch {
      // Ignore JSON parse / storage errors
    }
    return DEFAULT_SETTINGS
  })

  useEffect(() => {
    try {
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings))
    } catch {
      // Ignore quota/private browsing errors
    }
  }, [settings])

  const updateSetting = useCallback(<K extends keyof ReaderSettings>(key: K, value: ReaderSettings[K]) => {
    setSettings((prev) => ({ ...prev, [key]: value }))
  }, [])

  const resetSettings = useCallback(() => {
    setSettings(DEFAULT_SETTINGS)
  }, [])

  return {
    settings,
    updateSetting,
    resetSettings,
  }
}
