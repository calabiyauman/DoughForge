export const workspaceStyles = `
body:has(.ws),body:has(.df-shell){margin:0;background:#fbfaf6;color:#202435}
.ws,.df-shell.ws{font-family:Arial,sans-serif;min-height:100vh;background:#fbfaf6;color:#202435}
.ws main,.df-shell.ws main{max-width:980px;margin:auto;padding:12px 6vw 40px}
.ws.auth main{max-width:560px}
.ws.auth button[type=submit],.ws.auth .card button,.ws.auth button.facebook-login{width:100%}
.ws .facebook-continue{display:grid;gap:10px}
.ws button.facebook-login,.df-shell.ws button.facebook-login{background:#1877F2;color:#fff;border:0;gap:10px}
.ws button.facebook-login:hover:not(:disabled),.df-shell.ws button.facebook-login:hover:not(:disabled){background:#166fe5}
.ws button.facebook-login img{width:22px;height:22px;display:block;flex:none}
.ws h1{font:normal clamp(36px,4vw,48px)/1.08 Georgia,serif;letter-spacing:-.04em;margin:0 0 8px;color:#202435}
.ws h2{font:normal 26px/1.15 Georgia,serif;margin:0 0 8px}
.ws :is(p,label,small):where(:not(.cutter *)){color:#515665}
.ws a{color:#354edb;font-weight:600;text-decoration:none}
.ws form,.ws .card:where(:not(.cutter *)){background:white;border:1px solid #e4e2d8;border-radius:18px;padding:22px;display:grid;gap:14px;box-shadow:0 8px 40px #00000014}
.ws :is(input,select,textarea):where(:not(.cutter *)){width:100%;max-width:100%;border:1px solid #d6dae5;border-radius:10px;padding:10px 12px;font:inherit;background:white;min-height:44px}
.ws textarea{min-height:88px}
.ws button:where(:not(.cutter *)),.ws .btn{display:inline-flex;align-items:center;justify-content:center;border:0;border-radius:30px;padding:12px 18px;min-height:44px;background:#344ddb;color:white;font-weight:700;cursor:pointer}
.ws{overflow-x:clip;max-width:100%}
.ws .ok{color:#1d6b45}
.ws button.secondary{background:white;color:#202435;border:1px solid #d6dae5}
.ws .row,.ws .steps{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.ws .steps{grid-template-columns:repeat(3,1fr)}
.ws .error{color:#af3030}
.ws .muted{color:#515665}
.ws .order-email{border:1px solid #d6dae5;border-radius:12px;padding:14px;margin:12px 0;overflow-wrap:anywhere;color:#202435}
.ws .order-email dl{display:grid;grid-template-columns:auto 1fr;gap:4px 12px;margin:10px 0}
.ws .order-email dt{color:#515665}
.ws .order-email dd{margin:0}
.ws .order-email .order-email-text{white-space:pre-wrap;margin:0;color:#202435;border-top:1px solid #e4e2d8;padding-top:10px}
.ws .email-actions{display:flex;flex-wrap:wrap;gap:10px;margin:10px 0}
.ws .payment-links{margin:10px 0}
.ws .payment-links .buttons{margin:4px 0 8px}
.ws .payment-links p:empty{display:none}
.ws ul{padding-left:18px}
.ws .checklist{padding-left:18px}
.ws .thumb{width:56px;height:56px;object-fit:cover;border-radius:8px;margin-right:8px;vertical-align:middle}
.ws input[type=checkbox],.ws input[type=file]{width:auto}
.ws .agree{display:flex;align-items:flex-start;gap:10px;margin:12px 0;line-height:1.5}
.ws .agree input[type=checkbox]{flex:none;min-height:0;margin:4px 0 0}
.ws .df-nav button.secondary{padding:10px 16px}
.ws fieldset.card,.ws fieldset.card label,.ws fieldset.card .row,.ws form:has(fieldset.card)>*{min-width:0;margin:0}
.ws fieldset.card input,.ws-planner *{box-sizing:border-box}
.ws fieldset.card input[type=checkbox]{min-height:0}
.ws .ws-planner{display:grid;gap:18px;line-height:1.5;overflow-wrap:anywhere}
.ws-planner *{min-width:0}
.ws-planner p,.ws-planner h2{margin:0}
.ws-planner .actions{display:flex;align-items:center;gap:10px 16px;flex-wrap:wrap}
.ws-planner .actions h2{margin-right:auto}
.ws-planner .agenda,.ws-planner .reading{display:grid;grid-template-columns:150px 1fr;gap:10px}
.ws-planner .reading{grid-template-columns:repeat(5,1fr)}
.ws-planner .agenda,.ws-planner .reading,.ws-planner details{border-top:1px solid #e4e2d8;padding-top:12px}
.df-shell.ws main .ws-planner summary{padding:4px 0;border:0}
.ws-planner summary span,.ws-planner small{display:block;font-size:14px;margin-top:4px}
.ws-planner details[open]>*+*{margin-top:10px}
.df-shell.ws main .ws-planner>:is(.card,form,details){margin:0}
.ws-planner .reading .plan{grid-column:1/-1;justify-self:start;display:inline-flex;align-items:center;min-height:44px}
.df-shell.ws button.secondary[aria-pressed=true]{color:var(--accent);background:#eef1ff;border-color:var(--accent)}
.df-shell.ws .ws-planner button[aria-pressed=false]{background:#eff2fc;color:#354edb}
.ws-planner .reading b,.ws-planner .agenda time{font-size:14px}
.ws-planner button:disabled{opacity:.5;cursor:default}
.ws-planner a:hover,.ws-planner summary:hover b{text-decoration:underline}
.ws-planner button:hover:not(:disabled){box-shadow:0 0 0 2px #bec6f7}
.ws-planner :target{scroll-margin-top:24px;outline:2px solid #354edb;outline-offset:4px}
@media(max-width:720px){.ws-planner .agenda{grid-template-columns:1fr;gap:4px}.ws-planner .reading{grid-template-columns:repeat(2,1fr)}.ws-planner .reading strong,.ws-planner .actions h2{grid-column:1/-1;width:100%}.ws .ws-planner .card,.ws fieldset.card{padding:16px}}
.ws .area-tag{display:inline-flex;align-items:center;gap:5px;flex:none;border-radius:999px;padding:2px 9px;font-size:13px;font-weight:650;line-height:1.5;white-space:nowrap}
.ws .today{display:flex;align-items:center;flex-wrap:wrap;gap:8px 14px}
.df-shell.ws main .today h2{font:650 15px/1.4 var(--face);letter-spacing:0;margin:0}
.ws .today p{margin:0}
.ws .today ul{display:flex;flex-wrap:wrap;gap:8px;margin:0;padding:0;list-style:none}
.df-shell.ws .today li a{display:flex;align-items:center;gap:10px;min-height:44px;box-sizing:border-box;padding:7px 14px 7px 9px;background:white;border:1px solid #e4e2d8;border-radius:12px;color:#202435;font-size:15px;font-weight:550;line-height:1.35;text-decoration:none}
.df-shell.ws .today li a:hover{border-color:#354edb}
@media(max-width:720px){.ws .today ul{display:grid;width:100%}}
.ws .toolbar{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px 16px;margin-bottom:14px}
.ws .toolbar p,.ws .toolbar h2{margin:0}
.ws .buttons{display:flex;flex-wrap:wrap;gap:10px}
.ws .rows li .buttons button,.ws .toolbar button{padding:8px 14px;font-size:14px}
.df-shell.ws main .card>div>ul.rows,.ws ul.rows{list-style:none;margin:0;padding:0}
.df-shell.ws main ul.rows>li{padding:16px 0;border-top:1px solid #e4e2d8}
.ws .rows .entry{display:flex;align-items:center;flex-wrap:wrap;gap:10px 16px}
.ws .rows .entry>div:first-of-type{flex:1 1 220px;min-width:0}
.ws .rows .entry .thumb{margin:0;flex:none}
.ws .rows small{display:block;font-size:14px;line-height:1.5}
.ws .rows li form{margin-top:14px;padding-top:4px}
.ws .form-title:focus{outline:none}
.ws .empty-state{padding:26px 0;max-width:52ch}
.ws .empty-state p{margin:0 0 14px}
.df-shell.ws main form details,.df-shell.ws main .rows details{margin:0}
.df-shell.ws main form summary,.df-shell.ws main .rows summary,.df-shell.ws main details.quiet>summary{font-size:15px;font-weight:600;padding:12px 0}
.df-shell.ws main form details[open]>*+*{margin-top:14px}
.ws label.file{display:grid;gap:6px;justify-items:start}
.df-shell.ws main form+details{margin-top:18px}
.ws input[type=color]{padding:4px;height:44px}
.ws .hours>div{display:grid;grid-template-columns:minmax(130px,1fr) minmax(0,2fr);align-items:center;gap:10px;min-height:44px}
.ws .hours>div>span:not(.muted){display:flex;align-items:center;gap:10px}
.ws .hours .day{text-transform:capitalize}
.ws .hours input[type=time]{min-width:0;flex:1}
@media(max-width:480px){.ws .hours>div{grid-template-columns:minmax(0,1fr);gap:4px;padding-bottom:8px}.ws .hours input[type=time]{padding:10px 8px}}
.ws .password-field{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:end;gap:10px}
.ws .password-field button{min-width:76px}
.ws .setup-panel{display:grid;gap:12px;border:1px solid #e4e2d8;border-radius:14px;padding:16px;background:#fbfaf6;min-width:0}
.ws .setup-panel p,.ws .setup-panel h2,.ws .setup-panel h3{margin:0}
.ws .setup-panel h3{font-size:17px;color:#202435}
.ws .setup-panel ul{margin:0}
.ws .setup-start{display:grid;gap:16px;min-width:0}
.ws .setup-start[hidden]{display:none}
.ws .setup-start>div:first-child p{margin:0}
.ws .setup-start>button{justify-self:start}
.ws .setup-back{align-items:center}
.ws .setup-back p{margin:0;flex:1 1 220px}
.ws .choices{display:flex;flex-wrap:wrap;gap:8px}
.ws .choices button{padding:8px 14px;font-size:14px}
.ws .choices button[aria-pressed=true]{color:#354edb;background:#eef1ff;border-color:#354edb}
.ws .tones{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
.ws .tones button{flex-direction:column;align-items:flex-start;justify-content:flex-start;text-align:left;border-radius:14px;gap:6px;height:100%}
.ws .tones button small{font-weight:400;line-height:1.4}
.ws .tones button[aria-pressed=true]{color:#354edb;background:#eef1ff;border-color:#354edb}
@media(max-width:720px){.ws .tones{grid-template-columns:1fr}}
.ws .hours .copy-hours{display:grid;gap:10px;border-top:1px solid #e4e2d8;padding-top:14px}
.ws .hours .copy-hours>div:not(.buttons){display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
.ws .hours .copy-hours p{margin:0}
@media(max-width:560px){.ws .hours .copy-hours>div:not(.buttons){grid-template-columns:1fr}}
.ws main .danger-zone{border-color:#e3b5b0}
.ws button.danger{background:#a52a2a!important;color:white}
.ws dl.numbers{display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:12px;margin:0}
.ws dl.numbers div{border:1px solid #e4e2d8;border-radius:12px;padding:14px}
.ws dl.numbers dt{color:#515665;font-size:14px}
.ws dl.numbers dd{margin:4px 0 0;font-size:22px;font-weight:650}
@media(max-width:720px){.ws .row{grid-template-columns:1fr}.ws .steps{gap:6px}.ws .steps button{padding:8px;font-size:13px;line-height:1.3}}
@media print{.ws .df-nav,.ws .df-subnav,.ws .df-footer,.ws form,.ws button{display:none!important}.ws .card{box-shadow:none;border:0;padding:0}}
`
