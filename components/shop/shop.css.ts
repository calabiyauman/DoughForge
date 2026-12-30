export const shopStyles = `
body:has(.shop){margin:0;background:#fbf8f4;color:#262529}
.shop{--shop-accent:#344ddb;font-family:Arial,sans-serif;min-height:100vh;background:#fbf8f4;color:#262529;overflow-x:clip;max-width:100%;box-sizing:border-box}
.shop *{box-sizing:border-box}
.shop .skip-link{position:absolute;top:-90px;left:16px;z-index:100;background:white;padding:12px;color:#222}
.shop .skip-link:focus{top:8px}
.shop .shop-header{max-width:1280px;margin:auto;display:flex;align-items:center;justify-content:space-between;padding:18px 5vw;gap:18px}
.shop .brand{display:flex;align-items:center;gap:12px;color:#292329;text-decoration:none;font:700 18px/1.2 Georgia,serif}
.shop .brand img,.shop .brand-mark{width:48px;height:48px;border-radius:50%;object-fit:cover}
.shop .brand-mark{display:grid;place-items:center;background:#f1e0d6;color:#743f38;font-size:24px}
.shop .brand small{display:block;font:400 11px/1.5 Arial,sans-serif;text-transform:uppercase;letter-spacing:.1em;color:#6b6262}
.shop .shop-header nav{display:flex;gap:24px;align-items:center}
.shop .shop-header nav a{color:#4d4545;text-decoration:none;font-size:14px;font-weight:700}
.shop main,.shop .shop-body{max-width:1280px;margin:auto;padding:0 5vw 56px}
.shop h1,.shop h2,.shop h3{margin:0;font-weight:normal;font-family:Georgia,serif;color:#292329}
.shop h1{font-size:clamp(38px,4.7vw,64px);line-height:1.04;letter-spacing:-.04em}
.shop h2{font-size:clamp(29px,3vw,38px);letter-spacing:-.025em}
.shop h3{font-size:23px;line-height:1.18}
.shop p,.shop label,.shop small{font-family:Arial,sans-serif;color:#625c5b;line-height:1.5}
.shop .banner{background:#eef1ff;color:#3449b9;text-align:center;padding:10px 5vw;font-size:13px;font-weight:700}
.shop .shop-hero{display:grid;grid-template-columns:1.05fr .95fr;min-height:370px;background:#f1e5dd;border-radius:24px;overflow:hidden}
.shop .hero-copy{padding:clamp(28px,5vw,66px);align-self:center}
.shop .hero-copy>p:not(.eyebrow){font-size:17px;max-width:520px;margin:18px 0 25px}
.shop .eyebrow{text-transform:uppercase;letter-spacing:.13em;font-size:11px;font-weight:800;color:var(--shop-accent);margin:0 0 10px}
.shop .hero-photo{width:100%;height:100%;min-height:370px;object-fit:cover}
.shop .hero-action,.shop a.shop-action{display:inline-flex;align-items:center;justify-content:center;gap:20px;min-height:48px;border-radius:9px;padding:12px 20px;background:var(--shop-accent);color:white;font:700 14px/1.3 Arial,sans-serif;text-align:center;text-decoration:none}
.shop .shop-info{display:flex;gap:14px 36px;flex-wrap:wrap;padding:19px 4px 25px;border-bottom:1px solid #eadfd8;color:#6a5e5b;font-size:13px}
.shop .shop-info strong{color:#322a29;margin-right:6px}
.shop .layout{display:grid;grid-template-columns:minmax(0,1fr) minmax(300px,340px);gap:32px;align-items:start;margin-top:38px}
.shop .section-heading{display:flex;justify-content:space-between;align-items:end;gap:20px;margin-bottom:20px}
.shop .section-heading>p{max-width:225px;font-size:13px;margin:0}
.shop .category-list{display:flex;gap:8px;overflow:auto;margin-bottom:22px;padding-bottom:4px}
.shop button{border:0;border-radius:9px;min-height:44px;padding:11px 16px;background:var(--shop-accent);color:white;font:700 14px/1.3 Arial,sans-serif;cursor:pointer}
.shop button:disabled{opacity:.6;cursor:not-allowed}
.shop button.category{border:1px solid #ddd2cc;background:transparent;color:#645958;white-space:nowrap;font-weight:600}
.shop button.category.active{background:#30292a;color:white;border-color:#30292a}
.shop .grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:20px}
.shop .card{background:white;border:1px solid #eee5df;border-radius:16px;overflow:hidden;box-shadow:0 6px 24px #5c39350a}
.shop .card>a{display:block}
.shop .card>a img,.shop .photo-placeholder{display:block;width:100%;height:230px;object-fit:cover;background:#f2e8df}
.shop .photo-placeholder{display:grid;place-items:center;color:#8b776b;font:italic 20px Georgia,serif}
.shop .product-copy{display:grid;gap:8px;padding:20px}
.shop .product-copy p{font-size:14px;margin:0;min-height:42px}
.shop .product-copy small{display:block;font-size:12px}
.shop .product-category{font-size:11px;color:#96746e;text-transform:uppercase;letter-spacing:.1em;font-weight:700}
.shop .product-price{font-weight:700;color:#302a29;margin-top:4px}
.shop .product-copy button{width:100%;margin-top:8px}
.shop .product-copy .share-product{display:block;text-align:center;color:var(--shop-accent);font-size:12px;padding:5px}
.shop .request{position:sticky;top:18px;background:white;border:1px solid #eee3dc;border-radius:18px;padding:22px;display:grid;gap:14px;box-shadow:0 10px 35px #422a2110}
.shop .request h2{font-size:28px}
.shop .request-header{display:flex;justify-content:space-between;align-items:center}
.shop .request-header>span{display:grid;place-items:center;width:34px;height:34px;background:#f5ede7;border-radius:50%;font-weight:700;font-size:13px}
.shop .request p{margin:0;font-size:14px}
.shop .empty-cart{padding:18px 0;color:#817773!important}
.shop label{display:grid;gap:5px;font-size:13px;font-weight:700}
.shop input,.shop select,.shop textarea{width:100%;max-width:100%;border:1px solid #d8ceca;border-radius:8px;padding:10px 12px;font:400 15px/1.3 Arial,sans-serif;min-height:44px;background:white;color:#292329}
.shop input:focus,.shop select:focus,.shop textarea:focus,.shop button:focus-visible,.shop a:focus-visible{outline:3px solid #b6bff5;outline-offset:2px}
.shop textarea{min-height:80px;resize:vertical}
.shop .cart-lines{list-style:none;padding:0;margin:0;display:grid;gap:12px}
.shop .cart-lines li{display:grid;grid-template-columns:1fr auto;gap:5px 10px;border-bottom:1px solid #f0e9e4;padding:8px 0 13px;font-size:14px}
.shop .cart-lines li small{display:block}
.shop .quantity{display:flex;align-items:center;gap:8px}
.shop .quantity-button{min-width:34px;min-height:34px;padding:4px;background:#f5eeea;color:#372e2b;border-radius:6px;font-size:18px}
.shop button.remove{min-height:24px;padding:0;justify-self:start;background:none;color:#77645d;text-decoration:underline;font-size:12px}
.shop .totals{display:grid;gap:5px;border-bottom:1px solid #f0e9e4;padding-bottom:13px}
.shop .totals p{display:flex;justify-content:space-between;gap:10px}
.shop .totals strong{color:#302a29}
.shop .totals small{font-size:11px}
.shop .request-notice{background:#f8f3ee;border-radius:8px;padding:12px;font-size:12px!important}
.shop .waitlist{display:flex;align-items:center;gap:9px;font-weight:400}
.shop .waitlist input{width:18px;min-height:18px;height:18px;margin:0}
.shop .error{color:#a32a2a!important}.shop .ok{color:#176b48!important}.shop .muted{color:#625c5b}
.shop .mobile-cart{display:none}
.shop .shop-footer{max-width:1280px;margin:auto;padding:24px 5vw 38px;border-top:1px solid #eadfd8;display:flex;flex-wrap:wrap;justify-content:space-between;gap:12px;color:#756b66;font-size:12px}
.shop .shop-footer a{color:inherit}
.shop main.order-status{max-width:640px;padding:24px 20px}
.shop .order-status h1{margin-bottom:16px}
.shop .order-status .card{padding:18px;display:grid;gap:12px}
.shop .order-status .card+.card{margin-top:16px}
.shop .order-status .card p,.shop .order-status .card h2{margin:0}
.shop .pickup-editor{display:grid;gap:12px}
.shop .order-status h2{font-size:26px}
.shop .order-state{justify-self:start;padding:4px 12px;border-radius:999px;background:#eef1ff;color:#2a3fb8;font-weight:700}
.shop .order-pay{display:grid;gap:6px;text-align:center;overflow-wrap:anywhere}
.shop .order-back{display:inline-flex;align-items:center;min-height:44px;margin-top:12px;color:#354edb;font-weight:600}
.shop .shop-kicker{color:#354edb;font-weight:700}
@media(max-width:860px){.shop .layout{grid-template-columns:1fr}.shop .request{position:static}.shop .mobile-cart{display:flex;position:fixed;z-index:30;bottom:12px;left:5%;right:5%;justify-content:space-between;gap:10px;align-items:center;min-height:50px;background:var(--shop-accent);color:white;padding:12px 18px;border-radius:10px;font-size:14px;font-weight:700;text-decoration:none;box-shadow:0 5px 20px #0004}.shop .shop-footer{padding-bottom:90px}}
@media(max-width:580px){.shop .shop-header{padding:14px 5vw}.shop .shop-header nav{gap:12px}.shop .shop-header nav a{font-size:12px}.shop .shop-hero{grid-template-columns:1fr}.shop .hero-copy{padding:30px 24px}.shop .hero-photo{height:215px;min-height:0;grid-row:1}.shop .shop-info{display:grid;gap:8px}.shop .layout{margin-top:28px}.shop .section-heading{align-items:start}.shop .section-heading>p{display:none}.shop .grid{gap:10px}.shop .card>a img,.shop .photo-placeholder{height:150px}.shop .product-copy{padding:13px;gap:6px}.shop .product-copy h3{font-size:19px}.shop .product-copy p{font-size:12px;min-height:54px}.shop .product-copy button{padding:10px 6px;font-size:12px}}
@media(max-width:360px){.shop .grid{grid-template-columns:1fr}.shop .card>a img{height:210px}}
`
