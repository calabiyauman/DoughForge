export const channels=[
  ['UCTvYEid8tmg0jqGPDkehc_Q','Preppy Kitchen'],
  ['UCUvUKGDBCqJzV4OwJkQWCHg','King Arthur Baking'],
  ['UCTVR5DSxWPpAVI8TzaaXRqQ','Bake with Jack'],
  ['UCvw6Y1kr_8bp6B5m1dqNyiw','Claire Saffitz'],
  ['UCoMum0pwewO8_WtTlUQxGHw','Cupcake Jemma'],
  ['UCB9IPcQ_x8dO66s1Y9FZUDg','Bigger Bolder Baking'],
  ['UCtby6rJtBGgUm-2oD_E7bzw','Cooking tree'],
  ['UCcp9uRaBwInxl_SZqGRksDA','HidaMari Cooking'],
  ['UCvGmDL9aZ8f9DuutAsNZKWg','Bake With Anna Olson'],
] as const

export function entries(xml:string,channel:string,now=Date.now()) {
  if(xml.length>600000 || !xml.includes('<feed'))return []
  return xml.split('<entry>').slice(1,16).flatMap(part=>{
    const entry=part.split('</entry>')[0]
    const id=entry.match(/<yt:videoId>([\w-]{11})<\/yt:videoId>/)?.[1]
    const published=entry.match(/<published>([^<]+)<\/published>/)?.[1]
    const title=entry.match(/<title>([^<]+)<\/title>/)?.[1].replace(/&quot;/g,'"')
      .replace(/&apos;/g,"'").replace(/&amp;/g,'&').trim()
    if(!id||!title||!published||!(Date.parse(published)<=now))return []
    return [{id,title,channel,published}]
  })
}
