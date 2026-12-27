import { daysBetween } from './dates'

type VendorLead = {
  name: string
  county: string
  place: string
  center: [number, number] // Approximate host ZIP centroid, Zippopotam.us / GeoNames
  start: string | null
  end?: string
  status: 'Apply now' | 'Ask first' | 'Pending' | 'Closed'
  deadline?: string
  milestones?: { date: string; label: string }[]
  fee: string
  note: string
  evidence?: { kind: 'attendance' | 'estimate' | 'scale' | 'fit'; detail: string }
  links: [label: string, url: string][]
}

// Manual snapshot: check organizer pages (including the actual food category)
// before updating the review date. A posted form does not guarantee capacity.
const checked = '2026-12-26'
const leads: VendorLead[] = [
  {
    name: 'Minnesota State Fair', county: 'Ramsey', place: 'Minnesota State Fairgrounds, Saint Paul, MN',
    center: [44.9806, -93.1771], start: '2027-08-26', end: '2027-09-06', status: 'Apply now',
    evidence: { kind: 'attendance', detail: 'Organizer counted 1,923,325 admissions over 12 days in 2026. Not distinct buyers or a 2027 forecast.' },
    fee: 'Free application · food license 15% of gross revenue after applicable tax, plus expenses. Confirm 2027 terms.',
    note: 'Food & beverage applications accepted year-round, no deadline listed. Highly competitive. Include photos; budget for insurance and utilities.',
    links: [
      ['Food & beverage application and terms', 'https://www.mnstatefair.org/get-involved/concessions-and-exhibits/'],
      ['Fair attendance', 'https://www.mnstatefair.org/about/attendance/'],
    ],
  },
  {
    name: 'Pittsburgh Coffee & Chocolate Spring Festival', county: 'Allegheny', place: 'Monroeville Convention Center, Monroeville, PA',
    evidence: { kind: 'fit', detail: 'Explicit bakery and cottage vendor invitation at a chocolate festival. Attendance unknown.' },
    center: [40.429, -79.7623],
    start: '2027-03-13', end: '2027-03-13', status: 'Apply now', deadline: '2027-02-27',
    milestones: [{ date: '2027-01-05', label: 'Priority discount ends' }],
    fee: '$150 food booth through Jan 5, then $200 · optional power $50',
    note: 'Bakeries and cottage vendors welcome. Samples required. Provide insurance naming the organizer and venue, and confirm county health requirements.',
    links: [['Vendor application & rates', 'https://www.eventeny.com/events/pittsburghcoffeechocolatespringfestival-35774/']],
  },
  {
    name: 'Elk Expo', county: 'Elk', place: 'Elk Country Visitor Center, Benezette, PA',
    evidence: { kind: 'scale', detail: 'Organizer advertises 100+ vendors for 2027. This indicates scale and competition, not attendance.' },
    center: [41.3253, -78.3576],
    start: '2027-06-25', end: '2027-06-26', status: 'Apply now',
    fee: '2027 fee unknown · 2022 pages list $200 (10 × 10) or $300 (10 × 20) including membership',
    note: 'Apply for early spring review. Similar vendors limited; no new-vendor cutoff listed. Confirm the 2027 food price and do not pay before approval.',
    links: [
      ['New vendor application', 'https://elkexpo.com/new-vendors/'],
      ['Expo scale', 'https://elkexpo.com/'],
      ['2026 bakery examples', 'https://elkexpo.com/vendors/'],
      ['Prior 10 × 10', 'https://elkexpo.com/product/non-member-10x10-vendor-payment/'],
      ['Prior 10 × 20', 'https://elkexpo.com/product/non-member-10x20-vendor-payment/'],
    ],
  },
  {
    name: 'Chainsaw Carvers Rendezvous', county: 'Elk', place: 'Ridgway Mills Campground, Ridgway, PA',
    center: [41.3621, -78.7262],
    start: '2027-04-21', end: '2027-04-24', status: 'Apply now',
    fee: '$250 base per 10 × 10 ft food space · processing may be extra',
    note: 'Select Food, not Retail. The form’s Food option sets the base price. Confirm the total and your menu before paying; fees are nonrefundable. No cutoff listed.',
    links: [
      ['Vendor registration', 'https://register.chainsawrendezvous.org/vendors/'],
      ['2027 vendor details', 'https://chainsawrendezvous.org/2027/vendor-info/'],
    ],
  },
  {
    name: 'WoodFest', county: 'Clarion', place: 'Clarion Mall, Clarion, PA',
    center: [41.2123, -79.3773],
    start: '2027-03-19', end: '2027-03-21', status: 'Apply now',
    fee: '$200 for a food truck or trailer · general indoor spots $80–$189 for three days',
    note: 'Very limited outdoor spaces; no power or water. Ask woodfestpa@gmail.com before booking indoors for baked goods. No cutoff listed.',
    links: [['Vendor application & rates', 'https://woodfestpa.com/vendor-application/']],
  },
  {
    name: 'Groundhog Days in the Park', county: 'Jefferson', place: 'Barclay Square, Punxsutawney, PA',
    center: [40.9479, -78.9681],
    start: '2027-01-30', end: '2027-02-02', status: 'Ask first',
    fee: 'Food rate unconfirmed · $75 general / $500 commercial',
    note: 'Call 814-938-7700 ext. 2 now for bakery eligibility, the correct form and remaining space. Insurance required; neither form specifies a food price or cutoff.',
    links: [
      ['Chamber event', 'https://punxsutawney.com/about-punxsutawney/groundhog-day/'],
      ['General form (PDF)', 'https://punxsutawney.com/wp-content/uploads/2026/10/Groundhog-Day-Vendor.pdf'],
      ['Commercial form (PDF)', 'https://punxsutawney.com/wp-content/uploads/2026/10/Groundhog-Day-Commercial-vendor.pdf'],
    ],
  },
  {
    name: 'Groundhog Wine & Shine', county: 'Clearfield', place: 'Clearfield Fairgrounds, Expo 1 Building, Clearfield, PA',
    center: [41.021, -78.4435],
    start: '2027-01-30', end: '2027-01-30', status: 'Ask first',
    fee: 'Food fee unknown',
    note: 'Indoor festival, 21+ only. Ask the winery at 814-236-0910 for bakery eligibility, remaining space, price and deadline.',
    links: [['Vendor contact & event', 'https://starrhillwinery.com/groundhog-wine-and-shine']],
  },
  {
    name: 'Erie Home & Garden Show', county: 'Erie', place: 'Bayfront Convention Center, Erie, PA',
    center: [42.1316, -80.0864],
    start: '2027-03-19', end: '2027-03-21', status: 'Ask first',
    fee: 'Food & Wine Pavilion from $425 per 10 × 8 ft booth · confirm 2027 rate',
    note: 'Exhibitor requests available, subject to approval. Check bakery eligibility at 814-480-6035. No cutoff listed.',
    links: [
      ['Exhibitor request & rates', 'https://eriepromotions.com/erie-home-and-garden/erie-home-exhibit-request/'],
      ['Event dates', 'https://eriepromotions.com/erie-home-and-garden/'],
    ],
  },
  {
    name: 'Elk County Blizzard Fest', county: 'Elk', place: 'Ridgway, PA',
    center: [41.3621, -78.7262],
    start: '2027-02-26', status: 'Pending',
    fee: 'Food fee unknown',
    note: 'Weekend start confirmed. Ask the Chamber at 814-776-1424 for the food form, end date, booth price and deadline.',
    links: [['Chamber calendar', 'https://www.ridgwaychamber.com/community-events'], ['Contact', 'https://www.ridgwaychamber.com/contact']],
  },
  {
    name: 'Art in the Wilds', county: 'McKean', place: 'Evergreen Park, Kane, PA',
    center: [41.6619, -78.7978],
    start: null, status: 'Pending',
    fee: 'Food fee unknown',
    note: 'Usually the fourth full weekend in June. Ask the committee for 2027 dates and food concessions. The 2026 artist application excluded edible items.',
    links: [
      ['Organizer contact', 'https://www.artinthewilds.org/contact.html'],
      ['Event pattern', 'https://www.artinthewilds.org/about.html'],
      ['2026 exclusions', 'https://www.artinthewilds.org/artist-info.html'],
    ],
  },
  {
    name: 'Forest County Bigfoot Festival', county: 'Forest', place: 'Downtown Marienville, PA',
    center: [41.4622, -79.1306],
    start: '2027-06-11', end: '2027-06-13', status: 'Closed',
    fee: '$500 per food space if accepted',
    note: 'Sold out. Applications opened Oct 30, 2026 and closed at capacity. The organizer does not keep a waiting list.',
    links: [
      ['Closure FAQ', 'https://www.forestcountybigfootfestival.com/faqs'],
      ['Food rates', 'https://www.forestcountybigfootfestival.com/post/ready-to-sell-your-wares-2027-bigfoot-festival-vendor-applications-open-october-30'],
    ],
  },
  {
    name: 'Angelic Arts Festival', county: 'Blair', place: 'Community Farm Show Grounds, Williamsburg, PA',
    evidence: { kind: 'estimate', detail: 'Organizer estimates 2,831 guests in 2026. New venue in 2027; turnout may differ.' },
    center: [40.4025, -78.2558],
    start: '2027-09-11', end: '2027-09-12', status: 'Apply now',
    milestones: [
      { date: '2027-01-31', label: 'Lowest rate ends' },
      { date: '2027-04-30', label: 'Early rate ends' },
    ],
    fee: 'Day / weekend: $50 / $90 through Jan 31, $65 / $105 through Apr 30, then $75 / $120',
    note: 'Baked goods explicitly welcome. Pay with application; selection is curated. Categories can fill before the event.',
    links: [
      ['Vendor application', 'https://angelicartsfestival.com/2027-vendor-application/'],
      ['Eligibility & rates', 'https://angelicartsfestival.com/vendor-information/'],
    ],
  },
  {
    name: 'Westmoreland Arts & Heritage Festival', county: 'Westmoreland', place: 'Twin Lakes Park, Greensburg, PA',
    evidence: { kind: 'estimate', detail: '2027 sponsor kit estimates up to 100,000 visitors over four days annually. Not a verified count.' },
    center: [40.3074, -79.5424],
    start: '2027-07-01', end: '2027-07-04', status: 'Apply now',
    milestones: [{ date: '2027-01-31', label: 'Postmark & pay in full' }],
    fee: '$500 prepackaged only / $1,000 standard 10 × 10 ft tent · $100 late fee',
    note: 'Submit a priced menu. No on-site prep or packaging at the lower rate. No beverage sales. Late applications may still be considered.',
    links: [
      ['Food application (PDF)', 'https://artsandheritage.com/wp-content/uploads/2026/10/2027-Food-Application-Rules-Contract.pdf'],
      ['Organizer rules', 'https://artsandheritage.com/food/'],
      ['Organizer estimate (PDF)', 'https://artsandheritage.com/wp-content/uploads/2026/10/2027-Festival-Sponsorship-Kit-with-Form.pdf'],
    ],
  },
]

export function vendorGuide(today: string) {
  const stale = daysBetween(checked, today) > 30
  const listings = leads
    .filter(lead => (lead.end ?? lead.start ?? '2027-12-31') >= today)
    .map(lead => {
      const started = lead.start && lead.start <= today
      const milestones = [...(lead.milestones ?? [])]
      if (lead.deadline) milestones.push({ date: lead.deadline, label: 'Application deadline' })
      let status: string = lead.status
      if (started) status = 'Underway'
      else if (lead.deadline && today > lead.deadline) status = 'Closed'
      else if (stale && lead.status === 'Apply now') status = 'Recheck availability'
      return { ...lead, status, milestones }
    })
  return { checked, stale, listings }
}
