const path = require('path')

/** @type {import('next').NextConfig} */
const nextConfig = {
  transpilePackages: ['three'],
  async redirects() {
    return [{ source: '/login', destination: '/sign-in', permanent: false }]
  },
  async headers() {
    return [{
      source: '/workspace/:path*',
      headers: [
        { key: 'Content-Security-Policy', value: "frame-ancestors 'none'" },
        { key: 'X-Frame-Options', value: 'DENY' },
      ],
    }, {
      // The address itself opens the order, so keep it out of search, caches and referrers.
      source: '/shop/:slug/order/:token',
      headers: [
        { key: 'Content-Security-Policy', value: "frame-ancestors 'none'" },
        { key: 'X-Frame-Options', value: 'DENY' },
        { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
        { key: 'Referrer-Policy', value: 'no-referrer' },
        { key: 'Cache-Control', value: 'private, no-store' },
      ],
    }, {
      source: '/admin/:path*',
      headers: [
        { key: 'Content-Security-Policy', value: "frame-ancestors 'none'" },
        { key: 'X-Frame-Options', value: 'DENY' },
        { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
        { key: 'Referrer-Policy', value: 'same-origin' },
      ],
    }]
  },
  webpack: (config, { isServer, webpack }) => {
    // The public demo runs lib/workspace in the browser. Only our own lib/ files, and only
    // in client bundles, get small stand-ins for these Node modules.
    if (!isServer) {
      config.plugins.push(new webpack.NormalModuleReplacementPlugin(/^(node:)?(crypto|util|zlib)$/, (resource) => {
        if (!`${resource.context}${path.sep}`.startsWith(path.join(__dirname, 'lib') + path.sep)) return
        resource.request = path.join(__dirname, 'lib/demo/browser', resource.request.replace('node:', ''))
      }))
    }

    // Handle Three.js and other libraries
    config.externals.push({
      'utf-8-validate': 'commonjs utf-8-validate',
      'bufferutil': 'commonjs bufferutil',
    });
    
    return config;
  },
  // Optimized for Vercel deployment
  experimental: {
    esmExternals: 'loose',
  },
}

module.exports = nextConfig
