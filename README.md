# 2b-app · app web del second brain

App web per **leggere, scrivere, cercare e navigare il grafo** del mio second brain dal browser o dal telefono, senza installare nulla.

**Indirizzo:** <https://pietrofabbri.github.io/2b-app/>

Il second brain vive nella repo **privata** [`pietrofabbri/2b`](https://github.com/pietrofabbri/2b). Questa repo è **pubblica** perché le GitHub Pages gratuite lo richiedono, e per questo contiene **solo codice**: mai note, dati personali o token.

## Come funziona

- È una pagina statica (HTML, CSS, JavaScript), **senza dipendenze** e senza server.
- Parla **solo** con `api.github.com`, usando un token personale fine-grained che inserisci tu al primo accesso. La Content Security Policy blocca qualsiasi altra destinazione.
- La supervisione è una seconda pagina statica della stessa origine: legge l'accesso dell'app (chiave `2b-app:accesso`: se cambia, va cambiata anche in `pannello`) e ha una sua Content Security Policy, che in più consente i caratteri di Google Fonts.
- Il token resta nel tuo browser: per default solo finché chiudi la scheda; con *Ricordami* resta salvato su quel dispositivo. *Esci* lo cancella. Non finisce mai nell'URL o nella repo.
- **Ogni salvataggio è un commit** sulla repo del second brain. Poco dopo l'Action *Aggiorna il grafo* di quella repo aggiorna grafo, indici e collegamenti.
- **Il testo non salvato non si perde**: una bozza resta accanto all'accesso (chiave `2b-app:bozza`) finché non premi Salva, Annulla o Esci. Sopravvive a ricarica, telefono che chiude l'app e token scaduto.
- Se la stessa nota è cambiata su un altro dispositivo, le modifiche si uniscono da sole; negli stessi punti restano le due versioni, tra `<<<<<<<` e `>>>>>>>`, e si sceglie prima di salvare.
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
| Vista 3D: una mappa a livelli (ambito, progetto, cartella, documento) in cui si entra e si esce, più *Tutto insieme* con quattro geometrie, colori e filtri a scelta | `3` |
| Supervisione dei progetti: cosa aspetta te, prossimi lavori, schede da leggere e modificare. È la pagina [`pannello`](https://github.com/pietrofabbri/pannello) aperta dentro l'app | `s` |
| Pannello dei collegamenti in entrata e in uscita di ogni nota | |

### Ambiti della mappa

I primi due livelli della mappa si decidono in `_config/ambiti.json` **nella repo del second brain** (mai qui). Senza quel file gli ambiti si ricavano dai legami tra le repo.

```json
{
  "nomi": { "note/progetti": "Storico" },
  "temi_ignorati": ["bozza"],
  "ambiti": [{ "nome": "Casa", "descrizione": "…", "progetti": [{ "nome": "Orto", "contiene": ["repo-orto", "note/progetti/orto"] }] }]
}
```

`contiene` elenca repo, cartelle o file (`repo/percorso`): vince la voce più precisa, il resto finisce in *Da collocare*.

## Il token

1. Nella schermata di accesso c'è il link **«la pagina di creazione del token»**: nome, scadenza (90 giorni) e permesso *Contents* sono già compilati.
2. *Repository access* → **Only select repositories** → `2b` e, per la supervisione, `supervisione`. A un token già creato la repo si aggiunge con **Edit**, senza rifarlo.
3. *Repository permissions* → **Contents: Read and write**.
4. **Generate token**, copialo nell'app. Alla scadenza l'app ti riporta alla schermata di accesso: ripeti.

## Sviluppo

```bash
npm test              # test delle funzioni e regole di sicurezza della repo
npm run build         # copia src/ in dist/
npm run serve -- dist # prova in locale su http://localhost:8080/
```

Prove su telefono simulato, con un GitHub finto e dati inventati (servono Playwright e la repo `pannello` accanto a questa):

```bash
npm run telefono                        # iPhone, 320 px, Android e WebView; FOTO=cartella per le schermate, SOLO=parola per uno scenario
xvfb-run -a npm run telefono:webkit     # WebKitGTK: parente di Safari, non un iPhone
```

L'Action **Test e pubblicazione** esegue i test e pubblica `dist/` su GitHub Pages a ogni push su `main`.

| File | Contenuto |
| --- | --- |
| `src/index.html` | Struttura e Content Security Policy |
| `src/app.js` | Accesso, API di GitHub, viste, scorciatoie |
| `src/lib.js` | Funzioni pure: Markdown sicuro, wikilink, ricerca, base64 (testate) |
| `src/grafo.js` | Grafo a forze su canvas, senza librerie |
| `src/spazio-dati.js` | Vista 3D: gruppi, percorsi e geometrie, funzioni pure (testate) |
| `src/spazio-albero.js` | Mappa a livelli: albero, temi, legami riassunti, sfere dentro sfere (testate) |
| `src/mappa-vista.js` | Mappa a livelli: percorso, pannello, lenti, ricerca |
| `src/spazio.js` | Vista 3D: motore WebGL, camera, etichette, senza librerie |
| `src/spazio-vista.js` | Vista 3D: *Tutto insieme*: domande pronte, comandi, legenda, scheda del nodo |
| `src/supervisione.js` | Supervisione: sceglie il token e apre il riquadro del pannello, sempre sulla stessa origine |
| `src/style.css` | Stile, anche scuro e per telefono |

Scritta da zero il 2026-11-07 al posto dell'app del modello originale (non più disponibile), con la stessa idea: app statica pubblica che usa l'API di GitHub e un token personale. Licenza MIT.
