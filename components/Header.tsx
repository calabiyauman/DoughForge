import { SiteNav } from '@/components/brand/SiteNav'

export default function Header() {
  return (
    <header className="cutter-header">
      <SiteNav workspaceHref="/sign-in" />
      <div className="cutter-intro">
        <h1>Cookie cutter</h1>
        <p>Design custom cookie cutters for 3D printing with real-time preview. STL export stays in this browser.</p>
      </div>
    </header>
  )
}
