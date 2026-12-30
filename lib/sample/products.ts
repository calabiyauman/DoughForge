// Shared by the sample shop and the sample workspace. Nothing here is a real offer.
export const DEMO_PRODUCTS = [
  { name: 'Sourdough loaf', priceCents: 900, costCents: 260, dailyCapacity: 48, leadTimeHours: 24, category: 'Bread', sold: 28, image: 'loaf', pricingType: 'fixed', priceNote: 'Price per item.', description: 'A crusty, naturally leavened loaf, baked for sharing.' },
  { name: 'Butter croissant', priceCents: 425, costCents: 135, dailyCapacity: 120, leadTimeHours: 12, category: 'Pastries', sold: 64, image: 'croissants', pricingType: 'fixed', priceNote: 'Price per item.', description: 'Flaky, golden layers made with butter.' },
  { name: 'Cinnamon roll', priceCents: 475, costCents: 120, dailyCapacity: 80, leadTimeHours: 12, category: 'Pastries', sold: 46, image: 'cinnamon-rolls', pricingType: 'fixed', priceNote: 'Price per item.', description: 'A soft cinnamon swirl finished with icing.' },
  { name: 'Chocolate chip cookie', priceCents: 300, costCents: 80, dailyCapacity: 160, leadTimeHours: 12, category: 'Cookies', sold: 78, image: 'cookies', pricingType: 'fixed', priceNote: 'Price per item.', description: 'A generous chocolate chip cookie, baked in small batches.' },
  { name: 'Celebration cake', priceCents: 5200, costCents: 1650, dailyCapacity: 6, leadTimeHours: 48, category: 'Cakes', sold: 2, image: 'cake', pricingType: 'starting_at', priceNote: 'Final price depends on your design.', description: 'A made-to-order cake for birthdays and celebrations.' },
  { name: 'Seasonal cookie box', priceCents: 2400, costCents: 700, dailyCapacity: 30, leadTimeHours: 24, category: 'Seasonal', sold: 16, image: 'cookies', pricingType: 'fixed', priceNote: 'One dozen cookies.', description: 'A dozen cookies, boxed for sharing and gifting.' },
] as const
