import type { TrendTopic } from './types'

export const TREND_TOPICS: TrendTopic[] = [
  { name: 'Cinnamon rolls', article: 'Cinnamon_roll', tag: 'cinnamonrolls', category: 'Pastries', discussionQuery: '"cinnamon rolls"', mention: /\bcinnamon[\s-]?(?:rolls?|buns?)\b/i, occasionIds: ['christmas', 'mothers-day', 'new-year'] },
  { name: 'Sourdough', article: 'Sourdough', tag: 'sourdough', category: 'Bread', discussionQuery: 'sourdough', mention: /\bsourdoughs?\b/i, notAbout: /\bmesonet\b/i, occasionIds: [] },
  { name: 'Croissants', article: 'Croissant', tag: 'croissant', category: 'Pastries', discussionQuery: 'croissants', mention: /\bcroissants?\b/i, occasionIds: ['mothers-day', 'easter'] },
  { name: 'Chocolate chip cookies', article: 'Chocolate_chip_cookie', tag: 'chocolatechipcookies', category: 'Cookies', discussionQuery: '"chocolate chip cookies"', mention: /\bchoc(?:olate)?[\s-]?chip cookies?\b/i, occasionIds: ['christmas', 'halloween'] },
  { name: 'Cheesecake', article: 'Cheesecake', tag: 'cheesecake', category: 'Cakes', discussionQuery: 'cheesecake', mention: /\bcheesecakes?\b/i, notAbout: /\b(?:pin-?ups?|burlesque|adult)\b/i, occasionIds: ['valentines', 'thanksgiving', 'christmas'] },
  { name: 'Cupcakes', article: 'Cupcake', tag: 'cupcakes', category: 'Cakes', discussionQuery: 'cupcakes', mention: /\bcupcakes?\b/i, occasionIds: ['valentines', 'halloween', 'mothers-day'] },
  { name: 'Bagels', article: 'Bagel', tag: 'bagels', category: 'Bread', discussionQuery: 'bagels', mention: /\bbagels?\b/i, occasionIds: [] },
  { name: 'Macarons', article: 'Macaron', tag: 'macarons', category: 'Cookies', discussionQuery: 'macarons', mention: /\bmacarons?\b/i, occasionIds: ['valentines', 'mothers-day'] },
  { name: 'Tiramisu', article: 'Tiramisu', tag: 'tiramisu', category: 'Desserts', discussionQuery: 'tiramisu', mention: /\btiramis[uù](?![a-z])/i, occasionIds: ['valentines', 'christmas'] },
  { name: 'Carrot cake', article: 'Carrot_cake', tag: 'carrotcake', category: 'Cakes', discussionQuery: '"carrot cake"', mention: /\bcarrot[\s-]?cakes?\b/i, occasionIds: ['easter'] },
  { name: 'Brownies', article: 'Chocolate_brownie', tag: 'brownies', category: 'Desserts', discussionQuery: 'brownies', mention: /\bbrownies?\b/i, notAbout: /\b(?:guides?|guiding|girl ?scouts?|brownie (?:points?|badges?|leaders?|troops?))\b/i, occasionIds: ['valentines', 'halloween'] },
  { name: 'Gingerbread', article: 'Gingerbread', tag: 'gingerbread', category: 'Cookies', discussionQuery: 'gingerbread', mention: /\bgingerbreads?\b/i, notAbout: /\blego\b/i, occasionIds: ['christmas', 'thanksgiving'] },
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
