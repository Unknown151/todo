# Renoveringstavle

En delt opgavetavle til renoveringen. Det er ét hemmeligt link, man vælger sit navn, og så er man i gang. Den kører som en Cloudflare Worker med D1 og har ingen frameworks eller build-step.

```
src/worker.js          routing, auth og API
public/index.html      hele frontenden (vanilla JS/CSS)
public/manifest.json   + ikoner, så siden kan ligge på hjemmeskærmen
migrations/            0001_init.sql (skema), 0002_seed.sql (startdata)
wrangler.toml
```

## Opsætning

1. **Database.** `npx wrangler d1 create todo-db`, og indsæt id'et i `wrangler.toml` under `database_id`. (Det er allerede gjort for `todo-db`.)
2. **Secrets.** De sættes aldrig i repoet:
   ```bash
   openssl rand -base64 18 | tr '+/' '-_'   # brug outputtet som ACCESS_KEY
   npx wrangler secret put ACCESS_KEY
   openssl rand -hex 32                      # brug outputtet som SESSION_SECRET
   npx wrangler secret put SESSION_SECRET
   ```
3. **Workers Builds.** Gå til Cloudflare dashboard → Workers & Pages → `todo` → Settings → Builds → Connect og vælg GitHub-repoet.
   - Production branch: `main`
   - Deploy command: `npx wrangler d1 migrations apply todo-db --remote && npx wrangler deploy`
   - Non-production branches: lad standarden (`npx wrangler versions upload`) stå.
   - Hvis buildet fejler ved migrationerne med en rettighedsfejl, skal build-tokenet også have **D1 → Edit**.
   - Det starter ikke et build bare at koble repoet på. Det første build kommer først ved næste push til `main`.
4. **Domæne.** `todo.rsvn.dk` er sat som custom domain i `wrangler.toml` og oprettes automatisk ved deploy. `workers_dev = false` slår `*.workers.dev`-adressen fra.
5. **Del linket.** Send `https://todo.rsvn.dk/?k=<ACCESS_KEY>` til familien. Første besøg sætter en cookie, der holder i et år.

## Skift nøglen

Kør `npx wrangler secret put ACCESS_KEY` med en ny værdi. Så holder alle gamle links og cookies op med at virke, og man sender bare det nye link ud.

## Lokal udvikling

```bash
npm install
cp .dev.vars.example .dev.vars
npm run db:local
npm run dev
```

Åbn derefter http://localhost:8787/?k=lokal-test-noegle.

## Godt at vide

- **Changelogen er append-only.** Hver skrivning sker i samme `DB.batch()` som sin changelog-række, og triggers i databasen afviser UPDATE og DELETE på `changelog`.
- **Gendan** skriver `before`-tilstanden tilbage. Gendanner man en *oprettelse*, arkiveres opgaven, og en afhængighed eller milepæl fjernes. Gendannelsen bliver selv logget og kan altså også gendannes.
- **`X-User-Name`** sendes URI-kodet (`encodeURIComponent`), så navne med æ, ø og å overlever HTTP-headeren. Nye navne bliver tilføjet til `people`, første gang personen skriver noget.
- **Preview-versioner** fra andre branches end `main` kører mod **produktionsdatabasen** og får ikke migrationer. Brug dem til at kigge på UI og ikke til at eksperimentere med data. De ligger på en `*.workers.dev`-preview-URL, men kræver stadig nøglen. Sæt `preview_urls = false` i `wrangler.toml`, hvis du ikke vil have dem.
- **Hjemmeskærm på iPhone.** Hvis appen fra hjemmeskærmen viser "Du skal bruge linket", kan man indsætte linket i feltet på den side.
