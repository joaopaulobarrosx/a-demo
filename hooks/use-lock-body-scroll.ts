"use client"

import { useEffect } from "react"

let lockCount = 0
let originalOverflow = ""
let originalPaddingRight = ""

export function useLockBodyScroll(active: boolean = true) {
  useEffect(() => {
    if (!active) return
    if (typeof document === "undefined") return
    if (lockCount === 0) {
      const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth
      originalOverflow = document.body.style.overflow
      originalPaddingRight = document.body.style.paddingRight
      document.body.style.overflow = "hidden"
      if (scrollbarWidth > 0) document.body.style.paddingRight = `${scrollbarWidth}px`
    }
    lockCount++
    return () => {
      lockCount = Math.max(0, lockCount - 1)
      if (lockCount === 0) {
        document.body.style.overflow = originalOverflow
        document.body.style.paddingRight = originalPaddingRight
      }
    }
  }, [active])
}
