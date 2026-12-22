# 2b-app · app web del second brain

App web per **leggere, scrivere, cercare e navigare il grafo** del mio second brain dal browser o dal telefono, senza installare nulla.

**Indirizzo:** <https://pietrofabbri.github.io/2b-app/>

Il second brain vive nella repo **privata** [`pietrofabbri/2b`](https://github.com/pietrofabbri/2b). Questa repo è **pubblica** perché le GitHub Pages gratuite lo richiedono, e per questo contiene **solo codice**: mai note, dati personali o token.

## Come funziona

- È una pagina statica (HTML, CSS, JavaScript), **senza dipendenze** e senza server.
- Parla **solo** con `api.github.com`, usando un token personale fine-grained che inserisci tu al primo accesso. La Content Security Policy blocca qualsiasi altra destinazione.
- Il token resta nel tuo browser: per default solo finché chiudi la scheda; con *Ricordami* resta salvato su quel dispositivo. *Esci* lo cancella. Non finisce mai nell'URL o nella repo.
- **Ogni salvataggio è un commit** sulla repo del second brain. Poco dopo l'Action *Aggiorna il grafo* di quella repo aggiorna grafo, indici e collegamenti.
- L'HTML scritto nelle note **non viene mai eseguito**: il Markdown è convertito in modo sicuro (tutto escapato, link `javascript:` scartati).

## Cosa sa fare

| Funzione | Tasto |
| --- | --- |
| Elenco dei file per cartella, con filtro | |
| Lettura delle note con `[[wikilink]]` cliccabili (quelli mancanti si creano con un clic) | |
| Modifica e salvataggio | `e`, poi `Ctrl+S`; `Esc` annulla |
| Nuova nota in `00-inbox/` | `n` |
| Nota di oggi in `01-giornaliere/AAAA-MM-GG.md` | `o` |
| Ricerca in tutte le repo collegate al grafo (da `_grafo/indice.jsonl`) | `/` |
| Grafo interattivo (da `_grafo/grafo.json`): filtri per tipo, evidenzia, zoom anche a due dita, doppio clic apre | `g` |
| Vista 3D dello stesso grafo: quattro geometrie, colore, dimensione e luminosità a scelta, percorso tra due nodi, filtri | `3` |
| Pannello dei collegamenti in entrata e in uscita di ogni nota | |

## Il token

1. Nella schermata di accesso c'è il link **«la pagina di creazione del token»**: nome, scadenza (90 giorni) e permesso *Contents* sono già compilati.
2. *Repository access* → **Only select repositories** → solo `2b`.
3. *Repository permissions* → **Contents: Read and write**.
4. **Generate token**, copialo nell'app. Alla scadenza l'app ti riporta alla schermata di accesso: ripeti.

## Sviluppo

```bash
npm test              # test delle funzioni e regole di sicurezza della repo
npm run build         # copia src/ in dist/
npm run serve -- dist # prova in locale su http://localhost:8080/
```

L'Action **Test e pubblicazione** esegue i test e pubblica `dist/` su GitHub Pages a ogni push su `main`.

| File | Contenuto |
| --- | --- |
| `src/index.html` | Struttura e Content Security Policy |
| `src/app.js` | Accesso, API di GitHub, viste, scorciatoie |
| `src/lib.js` | Funzioni pure: Markdown sicuro, wikilink, ricerca, base64 (testate) |
| `src/grafo.js` | Grafo a forze su canvas, senza librerie |
| `src/spazio-dati.js` | Vista 3D: gruppi, percorsi e geometrie, funzioni pure (testate) |
| `src/spazio.js` | Vista 3D: motore WebGL, camera, etichette, senza librerie |
| `src/spazio-vista.js` | Vista 3D: domande pronte, comandi, legenda, scheda del nodo |
| `src/style.css` | Stile, anche scuro e per telefono |

Scritta da zero il 2026-11-07 al posto dell'app del modello originale (non più disponibile), con la stessa idea: app statica pubblica che usa l'API di GitHub e un token personale. Licenza MIT.
