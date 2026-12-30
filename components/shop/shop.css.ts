export const shopStyles = `
body:has(.shop){margin:0;background:#fbfaf6;color:#202435}
.shop{font-family:Arial,sans-serif;min-height:100vh;background:#fbfaf6;color:#202435}
.shop main,.shop .shop-body{max-width:1120px;margin:auto;padding:12px 6vw 24px}
.shop h1,.shop h2,.shop h3{margin:0 0 8px;font-weight:normal;font-family:Georgia,serif;color:#202435}
.shop h1{font-size:clamp(36px,4vw,52px);line-height:1.08;letter-spacing:-.04em}
.shop h3{font-size:22px}
.shop p,.shop label,.shop small{font-family:Arial,sans-serif;color:#515665}
.shop .banner{background:#eef1ff;color:#354edb;text-align:center;padding:12px 6vw;font-family:Arial,sans-serif;font-weight:600}
.shop .layout{display:grid;grid-template-columns:minmax(0,1.6fr) minmax(280px,.9fr);gap:24px;align-items:start}
.shop .filters,.shop .card,.shop form,.shop .request{background:white;border:1px solid #e4e2d8;border-radius:18px;padding:18px;display:grid;gap:12px;box-shadow:0 8px 40px #00000014}
.shop .grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px}
.shop img{width:100%;height:200px;object-fit:cover;border-radius:16px;background:#f3efe6}
.shop .price{font-family:Arial,sans-serif;font-weight:700;color:#202435}
.shop button{border:0;border-radius:30px;padding:12px 16px;background:#344ddb;color:white;font-weight:700;cursor:pointer;font-family:Arial,sans-serif}
.shop button.secondary{background:white;color:#202435;border:1px solid #d6dae5}
.shop input,.shop select,.shop textarea{width:100%;max-width:100%;border:1px solid #d6dae5;border-radius:10px;padding:10px 12px;font:inherit;font-family:Arial,sans-serif;min-height:44px}
.shop textarea{min-height:88px}
.shop .error{color:#af3030}
.shop .ok{color:#1d6b45}
.shop .muted{color:#515665}
.shop .shop-kicker{color:#354edb;font-weight:700;margin:0 0 8px}
.shop .shop-kicker img{display:inline-block;width:48px;height:48px;margin-right:12px;object-fit:contain;vertical-align:middle;background:white;border-radius:12px;box-shadow:0 0 0 1px #e4e2d8}
.shop .cart-lines{list-style:none;padding:0;margin:0;display:grid;gap:8px}
.shop{overflow-x:clip;max-width:100%}
.shop button{min-height:44px}
.shop a.shop-action{display:flex;align-items:center;justify-content:center;min-height:44px;border-radius:30px;padding:12px 16px;background:#344ddb;color:white;font:700 15px/1.3 Arial,sans-serif;text-align:center;text-decoration:none}
.shop a.shop-action:hover{background:#233692}
.shop main.order-status{max-width:640px;padding:24px 20px}
.shop .order-status h1{margin-bottom:16px}
.shop .order-status .card+.card{margin-top:16px}
.shop .order-status .card p,.shop .order-status .card h2{margin:0}
.shop .order-status h2{font-size:26px}
.shop .order-state{justify-self:start;padding:4px 12px;border-radius:999px;background:#eef1ff;color:#2a3fb8;font-weight:700}
.shop .order-pay{display:grid;gap:6px;text-align:center;overflow-wrap:anywhere}
.shop .order-back{display:inline-flex;align-items:center;min-height:44px;margin-top:12px;color:#354edb;font-weight:600}
@media(max-width:860px){.shop .layout,.shop .grid{grid-template-columns:1fr}.shop main{padding-left:5vw;padding-right:5vw}}
`
