import { SiteNav } from '@/components/brand/SiteNav'

export default function Header() {
  return (
    <header className="cutter-header">
      <SiteNav workspaceHref="/sign-in" earlyAccessHref="/#early-access" />
      <div className="cutter-intro">
        <h1>Cookie cutter</h1>
        <p>Design a custom cookie cutter, see it in 3D as you work, then download the file for your 3D printer.</p>
      </div>
    </header>
  )
}
