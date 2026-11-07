// Copia src/ in dist/ (la cartella pubblicata su GitHub Pages). Nessun bundler, nessuna dipendenza.
import { cpSync, rmSync, writeFileSync, readdirSync } from "node:fs";
rmSync("dist", { recursive: true, force: true });
cpSync("src", "dist", { recursive: true });
writeFileSync("dist/.nojekyll", "");
console.log("dist/:", readdirSync("dist").join(", "));
