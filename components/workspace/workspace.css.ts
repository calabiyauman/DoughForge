export const workspaceStyles = `
body:has(.ws),body:has(.df-shell){margin:0;background:#fbfaf6;color:#202435}
.ws,.df-shell.ws{font-family:Arial,sans-serif;min-height:100vh;background:#fbfaf6;color:#202435}
.ws main,.df-shell.ws main{max-width:980px;margin:auto;padding:12px 6vw 40px}
.ws.auth main{max-width:560px}
.ws.auth button[type=submit]{width:100%}
.ws h1{font:normal clamp(36px,4vw,48px)/1.08 Georgia,serif;letter-spacing:-.04em;margin:0 0 8px;color:#202435}
.ws h2{font:normal 26px/1.15 Georgia,serif;margin:0 0 8px}
.ws p,.ws label,.ws small{color:#515665}
.ws a{color:#354edb;font-weight:600;text-decoration:none}
.ws form,.ws .card{background:white;border:1px solid #e4e2d8;border-radius:18px;padding:22px;display:grid;gap:14px;box-shadow:0 8px 40px #00000014}
.ws input,.ws select,.ws textarea{width:100%;max-width:100%;border:1px solid #d6dae5;border-radius:10px;padding:10px 12px;font:inherit;background:white;min-height:44px}
.ws textarea{min-height:88px}
.ws button,.ws .btn{display:inline-flex;align-items:center;justify-content:center;border:0;border-radius:30px;padding:12px 18px;min-height:44px;background:#344ddb;color:white;font-weight:700;cursor:pointer}
.ws{overflow-x:clip;max-width:100%}
.ws .ok{color:#1d6b45}
.ws button.secondary{background:white;color:#202435;border:1px solid #d6dae5}
.ws .row,.ws .steps{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.ws .steps{grid-template-columns:repeat(3,1fr)}
.ws .error{color:#af3030}
.ws .muted{color:#515665}
.ws ul{padding-left:18px}
.ws .checklist{padding-left:18px}
.ws .thumb{width:56px;height:56px;object-fit:cover;border-radius:8px;margin-right:8px;vertical-align:middle}
.ws input[type=checkbox],.ws input[type=file]{width:auto}
.ws .df-nav button.secondary{padding:10px 16px}
@media(max-width:720px){.ws .row,.ws .steps{grid-template-columns:1fr}}
@media print{.ws .df-nav,.ws .df-subnav,.ws .df-footer,.ws form,.ws button{display:none!important}.ws .card{box-shadow:none;border:0;padding:0}}
`
