export const workspaceStyles = `
body:has(.ws){margin:0;background:#f7f5ef;color:#202435}
.ws{font-family:Arial,sans-serif;min-height:100vh}
.ws header,.ws main{max-width:980px;margin:auto;padding:24px 6vw}
.ws header{display:flex;justify-content:space-between;align-items:center;gap:16px}
.ws h1{font:normal 40px/1.1 Georgia,serif;margin:0 0 8px}
.ws p,.ws label,.ws small{color:#515665}
.ws a{color:#354edb;font-weight:600;text-decoration:none}
.ws form,.ws .card{background:white;border:1px solid #e0e3eb;border-radius:16px;padding:20px;display:grid;gap:14px}
.ws input,.ws select,.ws textarea{width:100%;border:1px solid #d6dae5;border-radius:9px;padding:10px 12px;font:inherit}
.ws button,.ws .btn{display:inline-flex;align-items:center;justify-content:center;border:0;border-radius:999px;padding:12px 18px;background:#354edb;color:white;font-weight:700;cursor:pointer}
.ws button.secondary{background:white;color:#202435;border:1px solid #d6dae5}
.ws .row{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.ws .error{color:#af3030}
.ws .muted{color:#636d82}
.ws ul{padding-left:18px}
@media(max-width:720px){.ws .row{grid-template-columns:1fr}}
`
