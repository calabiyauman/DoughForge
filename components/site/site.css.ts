export const siteStyles = `
body:has(.site){margin:0;background:#fbfaf6;color:#202435}
.site{font-family:Arial,sans-serif;min-height:100vh;background:#fbfaf6;color:#202435}
.site main{max-width:980px;margin:auto;padding:12px 6vw 40px}
.site h1,.site h2,.site h3{margin:0 0 8px;font-weight:normal;font-family:Georgia,serif;color:#202435}
.site h1{font-size:clamp(36px,4vw,52px);line-height:1.08;letter-spacing:-.04em}
.site p,.site label,.site small,.site li{font-family:Arial,sans-serif;color:#515665}
.site .banner{background:#eef1ff;color:#354edb;text-align:center;padding:12px 6vw;font-family:Arial,sans-serif;font-weight:600}
.site .card,.site .grid article{background:white;border:1px solid #e4e2d8;border-radius:18px;padding:18px;display:grid;gap:12px;box-shadow:0 8px 40px #00000014}
.site .grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px}
.site img{width:100%;height:200px;object-fit:cover;border-radius:16px;background:#f3efe6}
.site .price{font-family:Arial,sans-serif;font-weight:700;color:#202435}
.site a.btn{display:inline-flex;align-items:center;justify-content:center;border:0;border-radius:30px;padding:12px 18px;min-height:44px;background:#344ddb;color:white;font-weight:700;text-decoration:none}
.site .muted{color:#515665}
.site .site-kicker{color:#354edb;font-weight:700;margin:0 0 8px}
.site .site-kicker img{display:inline-block;width:48px;height:48px;margin-right:12px;object-fit:contain;vertical-align:middle;background:white;border-radius:12px;box-shadow:0 0 0 1px #e4e2d8}
.site{overflow-x:clip;max-width:100%}
@media(max-width:860px){.site .grid{grid-template-columns:1fr}.site main{padding-left:5vw;padding-right:5vw}}
`
