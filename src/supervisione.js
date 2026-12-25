// Supervisione: apre dentro l'app la pagina `pannello`, pubblicata sulla stessa origine.
// Schede e regole di modifica restano in un posto solo: qui si sceglie il token e si mostra il riquadro.
import { escapeHtml, repoSupervisione, indirizzoPannello, rottaPannello, urlNuovoToken } from "./lib.js";

const CHIAVE_PANNELLO = "pannello-token"; // token salvato dalla pagina del pannello, se usata da sola
const tokenPannello = () => { try { return !!localStorage.getItem(CHIAVE_PANNELLO); } catch { return false; } };

/**
 * @param {HTMLElement} contenitore
 * @param {{ repo: string, gh: (p: string) => Promise<any>, posto: string, attuale: () => boolean }} opz
 *   posto: rotta del pannello da cui ripartire; attuale: falso se nel frattempo si è passati ad altro
 * @returns {Promise<{ distruggi: () => void, posto: () => string, vai: (r: string) => void } | null>}
 */
export async function mostraSupervisione(contenitore, { repo, gh, posto, attuale }) {
  const supervisione = repoSupervisione(repo);
  contenitore.innerHTML = '<p class="piccolo">Apro la supervisione…</p>';
  let accesso = "app";
  try {
    await gh(`/repos/${supervisione}`);
  } catch (e) {
    if (e.message === "401" || !attuale()) return null;
    if (e.limite || (e.status !== 403 && e.status !== 404)) {
      contenitore.innerHTML = `<p class="errore">Supervisione non disponibile. ${escapeHtml(e.message)}.</p><button id="sup-riprova">Riprova</button>`;
      contenitore.querySelector("#sup-riprova").onclick = () => mostraDaCapo();
      return null;
    }
    if (!tokenPannello()) { guida(); return null; }
    accesso = "pannello";
  }
  if (!attuale()) return null;

  const riquadro = document.createElement("iframe");
  riquadro.className = "supervisione";
  riquadro.title = "Supervisione dei progetti";
  riquadro.src = indirizzoPannello(location.href, accesso, posto);
  contenitore.replaceChildren(riquadro);
  const dentro = () => { try { return rottaPannello(riquadro.contentWindow.location.hash); } catch { return ""; } };
  return {
    distruggi: () => riquadro.remove(),
    posto: dentro,
    vai: (r) => { if (r && r !== dentro()) riquadro.contentWindow.location.hash = r; },
  };

  function mostraDaCapo() { window.dispatchEvent(new HashChangeEvent("hashchange")); }

  function guida() {
    const nome = escapeHtml(supervisione.split("/")[1]);
    contenitore.innerHTML = `<div class="nota"><h1>Supervisione</h1>
      <p>Il token con cui sei entrato non vede la repo <strong>${nome}</strong>. Basta aggiungerla una volta.</p>
      <ol>
        <li>Apri <a href="https://github.com/settings/personal-access-tokens" target="_blank" rel="noopener noreferrer">i tuoi token su GitHub</a> e scegli quello di quest'app (di solito <strong>2b-app</strong>).</li>
        <li>Premi <strong>Edit</strong> e in <em>Repository access</em> aggiungi <strong>${nome}</strong> a quelle già scelte.</li>
        <li>Controlla che <em>Contents</em> sia <strong>Read and write</strong> e salva con <strong>Update</strong>.</li>
      </ol>
      <p class="piccolo">Se preferisci un token nuovo, <a href="${escapeHtml(urlNuovoToken(repo.split("/")[0]))}" target="_blank" rel="noopener noreferrer">crealo da qui</a> scegliendo entrambe le repo, poi premi Esci e rientra.</p>
      <button class="primario" id="sup-riprova">Fatto, riprova</button></div>`;
    contenitore.querySelector("#sup-riprova").onclick = () => mostraDaCapo();
  }
}
