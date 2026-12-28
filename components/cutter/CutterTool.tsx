'use client'

import ControlsPanel from '@/components/ControlsPanel'
import PreviewPanel from '@/components/PreviewPanel'
import { CookieCutterProvider } from '@/lib/context/CookieCutterContext'

export function CutterTool() {
  return (
    <CookieCutterProvider>
      <div className="flex flex-col lg:grid lg:grid-cols-3 gap-4 lg:gap-8 min-h-[calc(100vh-220px)]">
        <div className="lg:col-span-2 order-1 lg:order-2">
          <div className="h-[40vh] lg:h-full">
            <PreviewPanel />
          </div>
        </div>
        <div className="lg:col-span-1 order-2 lg:order-1">
          <ControlsPanel />
        </div>
      </div>
    </CookieCutterProvider>
  )
}
