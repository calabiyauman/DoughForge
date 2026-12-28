import Header from '@/components/Header'
import { CutterTool } from '@/components/cutter/CutterTool'

export default function CutterPage() {
  return (
    <div className="cutter min-h-screen">
      <style>{`
body:has(.cutter){margin:0;background:#fbfaf6;color:#202435}
.cutter{font-family:Arial,sans-serif;background:#fbfaf6;color:#202435}
.cutter-header{max-width:1280px;margin:0 auto}
.cutter-intro{max-width:1280px;margin:0 auto;padding:8px 6vw 20px}
.cutter-intro h1{font:normal clamp(36px,4vw,52px)/1.08 Georgia,serif;letter-spacing:-.04em;margin:0 0 8px;color:#202435}
.cutter-intro p{margin:0;color:#515665;font-size:17px;line-height:1.55;max-width:560px}
.cutter .df-nav,.cutter-intro{padding-left:0;padding-right:0;max-width:none}
`}</style>
      <div className="container mx-auto px-3 lg:px-4 py-2 lg:py-4 max-w-7xl">
        <Header />
        <CutterTool />
      </div>
    </div>
  )
}
