import type { TrendTopic } from './types'

export const TREND_TOPICS: TrendTopic[] = [
  { name: 'Cinnamon rolls', article: 'Cinnamon_roll', tag: 'cinnamonrolls', category: 'Pastries', redditQuery: 'cinnamon rolls', occasionIds: ['christmas', 'mothers-day', 'new-year'] },
  { name: 'Sourdough', article: 'Sourdough', tag: 'sourdough', category: 'Bread', redditQuery: 'sourdough bread', occasionIds: [] },
  { name: 'Croissants', article: 'Croissant', tag: 'croissant', category: 'Pastries', redditQuery: 'croissants bakery', occasionIds: ['mothers-day', 'easter'] },
  { name: 'Chocolate chip cookies', article: 'Chocolate_chip_cookie', tag: 'chocolatechipcookies', category: 'Cookies', redditQuery: 'chocolate chip cookies', occasionIds: ['christmas', 'halloween'] },
  { name: 'Cheesecake', article: 'Cheesecake', tag: 'cheesecake', category: 'Cakes', redditQuery: 'cheesecake', occasionIds: ['valentines', 'thanksgiving', 'christmas'] },
  { name: 'Cupcakes', article: 'Cupcake', tag: 'cupcakes', category: 'Cakes', redditQuery: 'cupcakes bakery', occasionIds: ['valentines', 'halloween', 'mothers-day'] },
  { name: 'Bagels', article: 'Bagel', tag: 'bagels', category: 'Bread', redditQuery: 'bagels bakery', occasionIds: [] },
  { name: 'Macarons', article: 'Macaron', tag: 'macarons', category: 'Cookies', redditQuery: 'macarons', occasionIds: ['valentines', 'mothers-day'] },
  { name: 'Tiramisu', article: 'Tiramisu', tag: 'tiramisu', category: 'Desserts', redditQuery: 'tiramisu', occasionIds: ['valentines', 'christmas'] },
  { name: 'Carrot cake', article: 'Carrot_cake', tag: 'carrotcake', category: 'Cakes', redditQuery: 'carrot cake', occasionIds: ['easter'] },
  { name: 'Brownies', article: 'Chocolate_brownie', tag: 'brownies', category: 'Desserts', redditQuery: 'brownies bakery', occasionIds: ['valentines', 'halloween'] },
  { name: 'Gingerbread', article: 'Gingerbread', tag: 'gingerbread', category: 'Cookies', redditQuery: 'gingerbread', occasionIds: ['christmas', 'thanksgiving'] },
]

export const TREND_TOPIC_NAMES = TREND_TOPICS.map((topic) => topic.name)

export const POPULAR_READING_KEYWORDS = [
  'bakery',
  'bake',
  'cake',
  'cookie',
  'bread',
  'pastry',
  'dessert',
  'gingerbread',
  'croissant',
  'sourdough',
  'cheesecake',
  'cupcake',
  'brownie',
  'macaron',
  'bagel',
  'christmas',
  'valentine',
  'easter',
  'thanksgiving',
  'halloween',
  'pie',
]
