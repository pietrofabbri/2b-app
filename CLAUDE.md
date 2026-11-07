# Claude · regole di 2b-app

Repo **pubblica**: contiene SOLO codice dell'app web del second brain di pietrofabbri (repo privata `pietrofabbri/2b`).

## Regole fisse

- **Mai** note, dati personali, nomi di persone, contenuti del second brain o token: né nel codice né nei test né nei commit. I test usano solo dati inventati.
- L'app parla solo con `https://api.github.com`. Non aggiungere altre destinazioni in `connect-src` né librerie da CDN.
- Niente script o stili inline, niente `eval`: la CSP in `src/index.html` li blocca. Gli stili dinamici si impostano da JS con `element.style`.
- Il Markdown delle note passa sempre da `markdownInHtml` in `src/lib.js`, che escapa tutto. Ogni nuova funzione di formattazione va testata anche contro l'iniezione di HTML.
- Il token resta in `sessionStorage` (o `localStorage` solo con *Ricordami*). Mai nell'URL, mai nei log.

## Lavorare

1. Logica pura in `src/lib.js`, con un test in `test/lib.test.js`.
2. `npm test && npm run build` devono essere verdi (anche `test/sicurezza.test.js`).
3. Commit `app: …`, `fix: …` o `docs: …`, poi push su `main`: l'Action *Test e pubblicazione* pubblica su Pages.
