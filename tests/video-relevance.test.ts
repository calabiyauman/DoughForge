import assert from 'node:assert/strict'
import test from 'node:test'
import { judgeVideo, videoSeconds, videoWords } from '../lib/trends/videoRelevance'
import { labelledVideos, laterVideos } from './helpers/labelledVideos'

function mistakes(videos: typeof labelledVideos) {
  return videos.flatMap(({ want, ...facts }) => {
    const { keep, score, why } = judgeVideo({ description: '', tags: [], categoryId: '', seconds: null, ...facts })
    return keep === want ? [] : [`${want ? 'dropped' : 'kept'} (${score}): ${facts.title} [${why.join(', ')}]`]
  })
}

test('the filter agrees with the videos marked by hand', () => {
  assert.deepEqual(mistakes(labelledVideos), [])
})

// Too little to go on: neither title teaches anything, and neither gives a recipe.
test('the filter misses only two of the later videos', () => {
  assert.deepEqual(mistakes(laterVideos).map((mistake) => mistake.replace(/ \[.*/, '')), [
    'dropped (2): Deck oven tour',
    'dropped (3): Shokupan | fluffy milk bread',
  ])
})

test('a stunt is caught from its tags when the title hides it', () => {
  const video = { title: 'The best cake recipe', description: '', categoryId: '22', seconds: 60 }
  assert.equal(judgeVideo({ ...video, tags: ['cake', 'baking'] }).keep, true)
  assert.equal(judgeVideo({ ...video, title: 'The best cake', tags: ['cake', 'prank'] }).keep, false)
})

test('lengths and search words', () => {
  assert.equal(videoSeconds('PT1H2M30S'), 3750)
  assert.equal(videoSeconds('PT45S'), 45)
  assert.equal(videoSeconds('P1DT1M'), 86460)
  assert.equal(videoSeconds('P0D'), 0)
  for (const bad of ['', 'an hour', undefined, 60]) assert.equal(videoSeconds(bad), null)
  assert.equal(videoWords({ topic: 'Macarons', category: 'Cookies' }), 'Macarons')
  assert.equal(videoWords({ topic: '', category: 'Cakes' }), 'cake')
  assert.equal(videoWords({ topic: '', category: '' }), 'baking')
})
