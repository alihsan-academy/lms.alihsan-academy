'use client'

import { useState, useEffect } from 'react'
import { Bell, BellOff, CheckCircle2, Loader2, X } from 'lucide-react'
import { toast } from 'sonner'

function urlBase64ToUint8Array(base64String: string) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4)
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/')
  const rawData = window.atob(base64)
  const outputArray = new Uint8Array(rawData.length)
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i)
  }
  return outputArray
}

export function PushNotificationPrompt() {
  const [status, setStatus] = useState<'loading' | 'unsupported' | 'ios-pwa-required' | 'unconfigured' | 'prompt' | 'granted' | 'denied'>('loading')
  const [isSubscribing, setIsSubscribing] = useState(false)
  const [dismissed, setDismissed] = useState(false)

  useEffect(() => {
    const checkState = async () => {
      if (
        typeof window === 'undefined' ||
        !('Notification' in window) ||
        !('serviceWorker' in navigator) ||
        !('PushManager' in window)
      ) {
        const isIOS = typeof navigator !== 'undefined' && /iPad|iPhone|iPod/.test(navigator.userAgent)
        const isStandalone =
          typeof window !== 'undefined' &&
          (window.matchMedia?.('(display-mode: standalone)').matches || (navigator as any).standalone === true)
        if (isIOS && !isStandalone) {
          if (sessionStorage.getItem('alihsan_push_dismissed') === '1') {
            setDismissed(true)
          }
          setStatus('ios-pwa-required')
          return
        }
        setStatus('unsupported')
        return
      }

      if (sessionStorage.getItem('alihsan_push_dismissed') === '1') {
        setDismissed(true)
      }

      try {
        const res = await fetch('/api/notifications/subscribe', { cache: 'no-store' })
        const data = await res.json()
        if (!data?.configured || !data?.publicKey) {
          setStatus('unconfigured')
          return
        }

        if (Notification.permission === 'denied') {
          setStatus('denied')
          return
        }

        const reg = await navigator.serviceWorker.register('/sw.js')
        const existingSub = await reg.pushManager.getSubscription()
        if (Notification.permission === 'granted' && existingSub) {
          // Ensure latest subscription is synced for this user
          await fetch('/api/notifications/subscribe', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              subscription: existingSub.toJSON(),
              deviceLabel: /Mobi|Android|iPhone/i.test(navigator.userAgent) ? 'Mobile' : 'Desktop',
            }),
          }).catch(() => {})
          setStatus('granted')
          return
        }

        setStatus('prompt')
      } catch {
        setStatus('unsupported')
      }
    }

    checkState()
  }, [])

  const handleEnable = async () => {
    setIsSubscribing(true)
    try {
      const permission = await Notification.requestPermission()
      if (permission !== 'granted') {
        setStatus(permission === 'denied' ? 'denied' : 'prompt')
        toast.error('Notifications permission was not granted.')
        return
      }

      const keyRes = await fetch('/api/notifications/subscribe', { cache: 'no-store' })
      const keyData = await keyRes.json()
      if (!keyData?.publicKey) {
        throw new Error('Push notifications are not configured yet.')
      }

      const reg = await navigator.serviceWorker.register('/sw.js')
      await navigator.serviceWorker.ready

      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(keyData.publicKey),
      })

      const saveRes = await fetch('/api/notifications/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subscription: sub.toJSON(),
          deviceLabel: /Mobi|Android|iPhone/i.test(navigator.userAgent) ? 'Mobile' : 'Desktop',
        }),
      })

      if (!saveRes.ok) {
        const err = await saveRes.json().catch(() => ({}))
        throw new Error(err.error || 'Failed to save notification device.')
      }

      setStatus('granted')
      toast.success('Class reminders enabled on this device! (1 hr, 30 mins & 10 mins before class)')
    } catch (err: any) {
      toast.error(err.message || 'Could not enable notifications on this device.')
    } finally {
      setIsSubscribing(false)
    }
  }

  if (loadingOrHidden(status, dismissed)) return null

  if (status === 'ios-pwa-required') {
    return (
      <div className="bg-blue-50 border border-blue-200 rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2 text-blue-900 font-medium">
          <Bell className="h-4 w-4 text-blue-700 shrink-0" />
          <span>
            On iPhone/iPad: tap <strong>Share → Add to Home Screen</strong>, then open the app from your Home Screen to enable class reminder notifications.
          </span>
        </div>
        <button
          type="button"
          onClick={() => {
            setDismissed(true)
            sessionStorage.setItem('alihsan_push_dismissed', '1')
          }}
          className="p-1 text-blue-700 hover:text-blue-950 cursor-pointer shrink-0"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    )
  }

  if (status === 'denied') {
    return (
      <div className="bg-amber-50 border border-amber-200 rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2 text-amber-900 font-medium">
          <BellOff className="h-4 w-4 text-amber-700 shrink-0" />
          <span>Notifications are blocked in your browser settings. Enable them to receive class reminders (1h, 30m &amp; 10m before).</span>
        </div>
        <button
          type="button"
          onClick={() => {
            setDismissed(true)
            sessionStorage.setItem('alihsan_push_dismissed', '1')
          }}
          className="p-1 text-amber-700 hover:text-amber-950 cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    )
  }

  if (status === 'granted') {
    return (
      <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-bold">
        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700 shrink-0" />
        <span>Device Reminders Active (1h · 30m · 10m)</span>
      </div>
    )
  }

  return (
    <div className="bg-emerald-50/80 border border-emerald-200 rounded-xl p-3 sm:p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div className="flex items-start sm:items-center gap-2.5">
        <div className="w-8 h-8 rounded-lg bg-[#1A6B4A] text-white flex items-center justify-center shrink-0">
          <Bell className="h-4 w-4" />
        </div>
        <div className="text-xs">
          <p className="font-bold text-emerald-950">Enable Class Reminders on This Device</p>
          <p className="text-emerald-800/80 font-medium">
            Get alerts 1 hour, 30 mins &amp; 10 mins before class—even when the app is closed.
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2 self-end sm:self-center shrink-0">
        <button
          type="button"
          onClick={handleEnable}
          disabled={isSubscribing}
          className="min-h-[40px] px-4 py-2 rounded-xl bg-[#1A6B4A] hover:bg-[#14553b] text-white text-xs font-bold flex items-center gap-1.5 shadow-xs cursor-pointer disabled:opacity-60"
        >
          {isSubscribing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Bell className="h-3.5 w-3.5" />}
          <span>{isSubscribing ? 'Enabling...' : 'Enable Notifications'}</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setDismissed(true)
            sessionStorage.setItem('alihsan_push_dismissed', '1')
          }}
          className="p-2 text-emerald-800/60 hover:text-emerald-950 rounded-lg cursor-pointer"
          title="Dismiss"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  )
}

function loadingOrHidden(status: string, dismissed: boolean) {
  if (dismissed && status !== 'granted') return true
  return status === 'loading' || status === 'unsupported' || status === 'unconfigured'
}
