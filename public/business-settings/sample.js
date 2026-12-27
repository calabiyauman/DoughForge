import { collector } from './import.js'
import { comingSources } from './panel.js'

// A made-up bakery. The .example addresses can never belong to anyone.
const details = {
  name: ['Maple & Crumb (sample)', 'home page'],
  about: ['Small-batch sourdough, pies and celebration cakes, baked fresh each morning.', 'home page'],
  phone: ['(555) 555-0142', '/contact'],
  email: ['hello@mapleandcrumb.example', '/contact'],
  address: ['12 Sample Street, Anytown, VT 05000', '/contact'],
  hours: ['Tue–Fri 7 am–3 pm\nSat 8 am–1 pm', '/visit'],
  website: ['https://mapleandcrumb.example', 'the address you entered'],
  orderUrl: ['https://mapleandcrumb.example/order', 'home page'],
}

async function sampleImport() {
  const { found, suggest } = collector('Sample import')
  for (const [key, [value, from]] of Object.entries(details)) suggest(key, value, { from })
  return { choices: [{ name: 'Sample', found, notes: ['This is a sample with a made-up bakery. Confirming saves it in this browser only.'] }] }
}

/** @type {import('./panel.js').ImportSource[]} */
export const demoSources = [
  {
    title: 'Try it with a sample', badge: 'Sample', button: 'Import sample details', run: sampleImport,
    text: 'See how it works with a made-up bakery website. No real website is read.',
  },
  {
    title: 'Your own website or Square', button: 'Sign in to import yours', href: '/sign-in?next=/workspace/settings',
    text: 'With a DoughForge workspace, one click reads your bakery’s website or your connected Square account.',
  },
  ...comingSources,
]
