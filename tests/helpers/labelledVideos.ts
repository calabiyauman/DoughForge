import type { VideoFacts } from '../../lib/trends/videoRelevance'

// Made-up videos, each marked by hand: would a bakery owner looking for baking videos want it?
type Labelled = { want: boolean; title: string } & Partial<VideoFacts>

// YouTube's category numbers.
const [MUSIC, VLOG, GAMING, COMEDY, ENTERTAINMENT, NEWS, HOWTO, EDUCATION] = ['10', '22', '20', '23', '24', '25', '26', '27']
const RECIPE = 'Ingredients: 500 g flour, 2 eggs, 100 g butter. Bake at 350°F for 25 minutes.'

export const labelledVideos: Labelled[] = [
  // Plainly baking.
  { want: true, title: 'How to Make Sourdough Bread for Beginners', categoryId: HOWTO, description: RECIPE },
  { want: true, title: 'Bakery Style Chocolate Chip Cookies', categoryId: HOWTO, description: RECIPE },
  { want: true, title: 'Perfect French Macarons, Step by Step', categoryId: EDUCATION },
  { want: true, title: 'Laminating croissant dough by hand', categoryId: VLOG, description: 'Three folds, resting the dough between each.' },
  { want: true, title: 'Buttercream flower piping tutorial', categoryId: HOWTO, seconds: 45 },
  { want: true, title: 'Éclairs with coffee cream', categoryId: HOWTO, description: RECIPE },
  { want: true, title: 'Conchas recipe | pan dulce at home', categoryId: VLOG, description: RECIPE },
  { want: true, title: 'Iced brown sugar matcha latte recipe', categoryId: HOWTO },
  { want: true, title: 'Cinnamon rolls that stay soft for days', categoryId: HOWTO, description: RECIPE },
  { want: true, title: 'ASMR baking: strawberry shortcake, no talking', categoryId: VLOG, description: RECIPE },
  // Running a bakery.
  { want: true, title: 'A day in the life of a small town bakery owner', categoryId: VLOG, description: 'Mixing dough at 3 am and boxing pastry orders.' },
  { want: true, title: 'How I price cakes for my home bakery', categoryId: EDUCATION },
  { want: true, title: 'Packing 200 cookie boxes for market day', categoryId: VLOG, description: 'My cottage bakery prep and packaging routine.' },
  // Baking, with words that sound like something else.
  { want: true, title: 'How to make a smash cake for a first birthday', categoryId: HOWTO, description: RECIPE },
  { want: true, title: 'Why your macarons fail and how to fix them', categoryId: HOWTO },
  { want: true, title: 'Stop ruining your sourdough: 5 mistakes', categoryId: HOWTO, description: 'Shaping, proofing and oven temperature.' },
  { want: true, title: 'Smashed croissant recipe', categoryId: HOWTO, description: RECIPE },
  { want: true, title: 'Killer brownies', categoryId: HOWTO, description: RECIPE },
  { want: true, title: 'Death by chocolate cake recipe', categoryId: HOWTO, description: RECIPE },
  { want: true, title: 'Minecraft birthday cake tutorial with buttercream', categoryId: HOWTO, description: RECIPE },
  { want: true, title: 'Bake Off style lemon drizzle cake recipe', categoryId: HOWTO, description: RECIPE },
  { want: true, title: 'Easy blender banana bread', categoryId: HOWTO, description: RECIPE },
  { want: true, title: 'Chicken pot pie from scratch', categoryId: HOWTO, description: RECIPE },
  { want: true, title: 'How to photograph your cakes with a phone', categoryId: HOWTO, description: 'Simple window light for bakery photos.' },
  { want: true, title: 'I tested 5 viral cookie recipes so you don’t have to', categoryId: ENTERTAINMENT, description: 'Comparing spread, texture and bake time.' },
  { want: true, title: 'Grandma’s Christmas favorites', categoryId: VLOG, description: `Her butter cookies. ${RECIPE}` },

  // Stunts, pranks and fights.
  { want: false, title: 'Groom destroys $5,000 wedding cake', categoryId: ENTERTAINMENT },
  { want: false, title: 'She smashed the cake in his face!', categoryId: COMEDY },
  { want: false, title: 'Fake cake prank on my brother (gone wrong)', categoryId: ENTERTAINMENT },
  { want: false, title: 'Bakery customer freaks out over a cupcake', categoryId: ENTERTAINMENT },
  { want: false, title: 'This wedding cake didn’t make it', categoryId: VLOG, description: 'My cousin wrecked it before the party. Baking took two days. Funny family prank.' },
  { want: false, title: 'Funniest baking fails of the year', categoryId: COMEDY },
  { want: false, title: 'Dropping a 6 foot wedding cake off a roof', categoryId: ENTERTAINMENT },
  // Television.
  { want: false, title: 'Great Bake Night S12E03 full episode', categoryId: ENTERTAINMENT },
  { want: false, title: 'Judges shocked by this cake | Cake Contest', categoryId: ENTERTAINMENT },
  { want: false, title: 'Is it cake or real? Guess the object', categoryId: ENTERTAINMENT },
  // Eating.
  { want: false, title: 'Giant cheesecake mukbang', categoryId: VLOG },
  { want: false, title: 'I only ate donuts for 24 hours', categoryId: ENTERTAINMENT },
  { want: false, title: '10,000 calorie cookie challenge', categoryId: ENTERTAINMENT },
  { want: false, title: 'ASMR eating honeycomb and chocolate cake', categoryId: VLOG },
  // Something else at a bakery.
  { want: false, title: 'Exterminator finds huge nest inside bakery wall', categoryId: HOWTO },
  { want: false, title: 'Car crashes into downtown bakery', categoryId: NEWS },
  { want: false, title: 'Cockroaches found in cake shop kitchen', categoryId: NEWS },
  // Words for bakes that mean something else, some of them real tutorials.
  { want: false, title: 'Cake smash photoshoot tutorial', categoryId: HOWTO, description: 'Lighting and posing for first birthday sessions.' },
  { want: false, title: 'How to bake your makeup for beginners', categoryId: HOWTO },
  { want: false, title: 'How to clear cookies on your phone', categoryId: HOWTO },
  { want: false, title: 'Blender donut tutorial part 1', categoryId: EDUCATION },
  { want: false, title: 'Crochet cupcake tutorial', categoryId: HOWTO },
  { want: false, title: 'Polymer clay cake tutorial', categoryId: HOWTO },
  { want: false, title: 'How to make a diaper cake', categoryId: HOWTO },
  { want: false, title: 'Clean your oven with baking soda', categoryId: HOWTO },
  { want: false, title: 'How to make a cake in Minecraft', categoryId: GAMING },
  { want: false, title: 'American Pie guitar lesson', categoryId: MUSIC },
  { want: false, title: 'Easy messy bun tutorial', categoryId: HOWTO },
  { want: false, title: 'Cupcake bath bombs you can sell', categoryId: HOWTO, description: 'Mix the citric acid, then press into molds.' },
  { want: false, title: 'Cookies and cream hair color', categoryId: HOWTO },
  // Cooking, but not baking.
  { want: false, title: 'Crispy fried chicken recipe', categoryId: HOWTO, description: '2 cups flour, 1 tbsp paprika.' },
  { want: false, title: 'Maryland crab cakes recipe', categoryId: HOWTO, description: '1 lb crab, 1 egg.' },
  { want: false, title: 'Baked salmon in 15 minutes', categoryId: HOWTO, description: 'Bake at 400°F.' },
]

// Written after the filter, to see how it does on titles it wasn't built around.
export const laterVideos: Labelled[] = [
  { want: true, title: 'Rye levain, start to finish', categoryId: HOWTO, description: `Rye bread. ${RECIPE}` },
  { want: true, title: 'Royal icing transfers for sugar cookies', categoryId: HOWTO },
  { want: true, title: 'Russian honey cake (medovik)', categoryId: VLOG, description: RECIPE },
  { want: true, title: 'Pâte à choux explained', categoryId: EDUCATION },
  { want: true, title: 'Kolaches the way my aunt made them', categoryId: VLOG, description: RECIPE },
  { want: true, title: 'Stollen for the holidays', categoryId: HOWTO, description: RECIPE },
  { want: true, title: '3 ways to braid challah', categoryId: HOWTO },
  { want: true, title: 'Wedding cake delivery: four tiers, one van', categoryId: VLOG, description: 'How I move tiered cakes for my home bakery.' },
  { want: true, title: 'Deck oven tour', categoryId: EDUCATION, description: 'The ovens we use in our bakery.' },
  { want: true, title: 'Shokupan | fluffy milk bread', categoryId: VLOG },
  { want: true, title: 'Painting a cake with cocoa butter', categoryId: HOWTO },
  { want: true, title: 'Pumpkin pie with a flaky crust', categoryId: ENTERTAINMENT, description: RECIPE },
  { want: true, title: 'Scaling a muffin recipe for 100', categoryId: EDUCATION },
  { want: true, title: 'Building block cake tutorial for kids’ parties', categoryId: HOWTO, description: RECIPE },
  { want: false, title: 'Kid jumps into birthday cake', categoryId: ENTERTAINMENT },
  { want: false, title: 'Bride throws cake at guests', categoryId: COMEDY },
  { want: false, title: 'World’s largest cookie. Can we finish it?', categoryId: ENTERTAINMENT },
  { want: false, title: 'Baker argues with neighbor on live TV', categoryId: NEWS },
  { want: false, title: 'Fire at historic bakery', categoryId: NEWS },
  { want: false, title: 'Taste testing every gas station donut', categoryId: ENTERTAINMENT },
  { want: false, title: 'Couple fights over the last cupcake', categoryId: VLOG },
  { want: false, title: 'Cake Parade live at the arena', categoryId: MUSIC },
  { want: false, title: 'Cupcake nails tutorial', categoryId: HOWTO },
  { want: false, title: 'Chocolate cake eyeshadow tutorial', categoryId: HOWTO },
  { want: false, title: 'Felt cookies pattern for beginners', categoryId: HOWTO },
  { want: false, title: 'How to get icing off your windshield', categoryId: HOWTO },
  { want: false, title: 'Donut pillow DIY tutorial', categoryId: HOWTO },
  { want: false, title: 'Hidden camera catches bakery thief', categoryId: ENTERTAINMENT },
  { want: false, title: 'Street food tour: 20 desserts in one night', categoryId: VLOG },
  { want: false, title: 'Cake cutting at our wedding', categoryId: VLOG },
]
