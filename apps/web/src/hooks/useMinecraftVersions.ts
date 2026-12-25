import { useCallback, useEffect, useState } from 'react'
import { api } from '@/lib/api'

export function useMinecraftVersions(software: string, active = true) {
  const [versions, setVersions] = useState<string[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    if (!software) return
    setLoading(true)
    setError(null)
    try {
      const res = await api<string[]>(`/minecraft/versions?software=${encodeURIComponent(software.toLowerCase())}`)
      setVersions(Array.isArray(res) ? res : [])
    } catch (cause) {
      setVersions([])
      setError(cause instanceof Error ? cause.message : 'Could not load Minecraft versions.')
    } finally {
      setLoading(false)
    }
  }, [software])

  useEffect(() => {
    if (!active) return
    setVersions([])
    void load()
  }, [active, load])

  return { versions, loading, error, refresh: load }
}
