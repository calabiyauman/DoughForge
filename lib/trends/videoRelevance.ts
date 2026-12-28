// Decides which YouTube results are about baking, using only what YouTube returns for each video.

export type VideoFacts = {
  title: string
  description: string
  tags: string[]
  categoryId: string
  // Null when YouTube doesn't say.
  seconds: number | null
}

const CATEGORY_WORDS: Record<string, string> = {
  Bread: 'bread', Cakes: 'cake', Cookies: 'cookie', Desserts: 'dessert', Drinks: 'latte', Pastries: 'pastry',
}

export function videoWords({ topic, category }: { topic: string; category: string }): string {
  return topic || CATEGORY_WORDS[category] || 'baking'
}

const any = (...patterns: string[]) => new RegExp(`\\b(?:${patterns.join('|')})\\b`)

const BAKES = [
  '(?<!crab |fish |rice )cakes?', 'cupcakes?', 'cheesecakes?', 'shortcakes?', 'cookies?', 'brownies?', 'blondies?', 'biscuits?', 'shortbread', 'gingerbread',
  'bread', 'sourdough', 'focaccia', 'brioche', 'bagels?', 'pretzels?', 'baguettes?', 'ciabatta', 'challah', 'babka', 'loaf', 'loaves', 'buns?', 'conchas?', 'pan dulce',
  '(?:cinnamon|swiss|dinner|bread|jelly|milk|morning|sweet) rolls?', 'cinnamon knots?',
  'croissants?', 'pastry', 'pastries', 'eclairs?', 'choux', 'profiteroles?', 'pies?', 'tarts?', 'tartlets?', 'galettes?', 'scones?', 'muffins?', 'baklava', 'kouign amann',
  'donuts?', 'doughnuts?', 'malasadas?', 'churros?', 'macarons?', 'macaroons?', 'meringues?', 'past(?:el|eis) de nata', 'tiramisu', 'pavlova', 'cannoli', 'strudels?', 'stollen', 'panettone', 'kolaches?', 'madeleines?', 'shokupan', 'levain', 'mochi', 'tres leches', 'dubai chocolate',
  'latte', 'matcha', 'chai', 'dough', 'buttercream', 'frosting', 'icing', 'fondant', 'ganache',
  'bakers?', 'bakery', 'bakeries', 'knead(?:ing)?', 'proofing', 'laminating', 'piping',
]
const BAKING = any(...BAKES, 'bak(?:e|es|ing)(?! soda| powder)')
// Dinners are baked too, so away from the title the verb isn't enough.
const NAMED = any(...BAKES)
const TEACHING = any(
  'recipes?', 'how to', 'how i', 'tutorial', 'step by step', 'for beginners', 'from scratch', 'homemade', 'at home', 'techniques?', 'tips', 'mistakes', 'decorating', 'no[- ]knead', 'no[- ]bake',
)
const TRADE = any(
  'bakery owner', '(?:home|cottage|micro) ?bakery', 'bakery business', '(?:start|open|run)(?:ing)? a bakery', 'market day', 'day in (?:the|my) life',
)
const AMOUNTS = /\b\d+(?:[./]\d+)?\s*(?:g|grams?|kg|ml|cups?|tbsp|tablespoons?|tsp|teaspoons?|oz|ounces?|lbs?)\b|\b\d{3}\s*(?:°|degrees)|\bpreheat\b/

// Words that usually mean a stunt, a show or an eating video. A real recipe can outweigh them.
const STUNT = any(
  'prank\\w*', 'gone wrong', 'caught on camera', 'freak(?:s|ed|ing)? ?out', 'revenge', 'food fight', 'reacts?', 'reaction',
  'destroy\\w*', 'destruction', 'demolish\\w*', 'wreck\\w*', 'ruin(?:s|ed|ing)? (?:his|her|their|my)', 'cake smash', 'smash(?:es|ed|ing)? (?:the|a|his|her|their|my|into)', 'dropping a',
  '(?:epic|funny|funniest|worst|hilarious) .*fails?', 'fails? compilation', 'try not to',
  's\\d{1,2} ?e\\d{1,2}', 'full episode', 'episode \\d+', 'season \\d+', 'bake off', 'is it cake', 'cake boss', '(?:cake|cupcake) wars', 'baking championship', 'judges', 'contestants?', 'eliminated', 'reality (?:tv|show)',
  'mukbang', 'asmr eating', 'eating (?:show|sounds|challenge|only)', 'only ate', 'for 24 hours', 'calories? .*challenge', 'food challenge',
  'minecraft', 'roblox', 'fortnite',
)
// Words that mean the video is about something else, however much it talks about cake.
const ELSEWHERE = any(
  'exterminat\\w*', 'infest\\w*', '(?:cock)?roach(?:es)?', 'rats?', 'rodents?', 'pest control', 'health inspector', 'crash(?:es|ed)? into', 'robbery', 'arrested', 'shooting', 'lawsuit',
  'make-?up', 'concealer', 'eye ?shadow', 'lipstick', 'lip gloss', 'skincare', 'perfume', 'nail art', '(?:gel|acrylic|press[- ]on|cake|cupcake|donut|cookie) nails', 'hairstyles?', 'hair', 'messy bun', 'workout', 'photo ?shoot', 'photo session', 'lightroom',
  'crochet\\w*', 'knitting', 'amigurumi', 'sewing', 'quilt\\w*', 'embroidery', 'felt (?:food|cakes?|cupcakes?|cookies?|donuts?)', 'pillows?', 'plush\\w*', 'costumes?', 'earrings?', 'keychains?', 'origami', 'resin', 'polymer clay', 'air[- ]dry clay', 'slime', 'play-?doh', 'soap', 'bath bombs?', 'candle making', '(?:diaper|towel) cakes?',
  'blender (?:donut|doughnut|tutorial|\\d)', '3d model\\w*', 'how to draw', 'cookie (?:clicker|run|consent)', 'gameplay', 'clear(?:ing)? (?:your )?(?:cookies|cache)', 'browser', 'pie chart', 'raspberry pi', 'windshield', 'de-?icing',
  'guitar', 'lyrics?', 'official (?:music )?video', 'karaoke', 'cannabis', 'thc',
  '(?:bak(?:e|ed|ing)|roast(?:ed)?|fried|grilled) (?:chicken|salmon|fish|ziti|potato(?:es)?|turkey|ham|ribs|beans)',
)

const LESSONS = ['26', '27'] // Howto & Style, Education
const SHOWS = ['1', '10', '17', '20', '23', '24', '25', '30', '43', '44'] // Film, music, sport, gaming, comedy, entertainment, news, movies, shows, trailers

type Reading = { title: string; about: string; opening: string; facts: VideoFacts }

// Each rule adds its points once. Kept at KEEP_AT or more.
const RULES: { why: string; points: number; applies: (reading: Reading) => boolean }[] = [
  { why: 'names a bake in the title', points: 3, applies: ({ title }) => BAKING.test(title) },
  { why: 'teaches something', points: 2, applies: ({ title }) => TEACHING.test(title) },
  { why: 'is about running a bakery', points: 2, applies: ({ title, about }) => TRADE.test(title) || TRADE.test(about) },
  { why: 'mentions baking in the description or tags', points: 1, applies: ({ about }) => BAKING.test(about) },
  { why: 'gives amounts or oven heat', points: 3, applies: ({ about }) => AMOUNTS.test(about) },
  { why: 'is filed under how-to or education', points: 1, applies: ({ facts }) => LESSONS.includes(facts.categoryId) },
  { why: 'is filed under entertainment, music, games or news', points: -2, applies: ({ facts }) => SHOWS.includes(facts.categoryId) },
  { why: 'is only a few seconds, or hours long', points: -2, applies: ({ facts: { seconds } }) => seconds !== null && (seconds < 10 || seconds > 3 * 3600) },
  { why: 'sounds like a stunt, show or eating video', points: -5, applies: ({ title }) => STUNT.test(title) },
  { why: 'is tagged like a stunt, show or eating video', points: -2, applies: ({ opening }) => STUNT.test(opening) },
  { why: 'is about something else', points: -10, applies: ({ title }) => ELSEWHERE.test(title) },
  { why: 'is tagged as something else', points: -2, applies: ({ opening }) => ELSEWHERE.test(opening) },
]
const KEEP_AT = 4

const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').replace(/[‘’]/g, "'").toLowerCase()

export function judgeVideo(facts: VideoFacts): { keep: boolean; score: number; why: string[] } {
  const title = plain(facts.title)
  const tags = plain(facts.tags.join(', '))
  const description = plain(facts.description)
  const reading: Reading = { title, about: `${tags} ${description}`, opening: `${tags} ${description.slice(0, 300)}`, facts }
  const matched = RULES.filter(({ applies }) => applies(reading))
  const score = matched.reduce((total, { points }) => total + points, 0)
  // Teaching and amounts alone could be any recipe.
  const baking = BAKING.test(title) || NAMED.test(reading.about)
  return { keep: baking && score >= KEEP_AT, score, why: matched.map(({ why }) => why) }
}

// YouTube gives lengths like PT1H2M30S.
export function videoSeconds(duration: unknown): number | null {
  const match = typeof duration === 'string' && /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(duration)
  if (!match) return null
  const [days, hours, minutes, seconds] = match.slice(1).map((value) => Number(value ?? 0))
  return ((days * 24 + hours) * 60 + minutes) * 60 + seconds
}
