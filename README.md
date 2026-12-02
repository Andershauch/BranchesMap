# JOBVEJ

Mobil-first beta for et interaktivt kort over Sjællands kommuner, brancher og jobestimater.

## Status

- full-screen kortoplevelse optimeret til mobil
- bottom sheet for kommune-preview og expanded state
- PWA-baseline med manifest, app-ikoner og service worker
- installerbar på Android
- follow-spor med første version af change detection og in-app status
- kiosk-mode kan aktiveres eksplicit med `?kiosk=1` for reception-touchskærme
- kiosk-mode viser QR-handoff og attract-mode uden at påvirke normal mobilbrug
- roadmap og sprintstatus vedligeholdes i `roadmap.md`

## Runtime-overblik

Appen kører som en `Next.js` App Router-løsning med tre primære lag:

- `app/` leverer ruter, layouts og server-renderede entrypoints
- `components/` leverer den interaktive klientoplevelse, herunder kort, sheets og kiosk-adfærd
- `lib/server/` samler auth, origin checks, sikkerhedsheaders, persistence, rate limiting og integrationslogik
- `prisma/` definerer persistence-modellen for medarbejderkonti, invitationer, importerede tal, audit og rate-limit buckets
- `scripts/` håndterer import, dataklargøring og operationelle hjælpekommandoer uden for runtime-pathen

V1-arkitekturen kan læses som fem konkrete spor:

- route-lag: locale-ruter, API-ruter og server-renderede entrypoints
- klient-lag: kort, sheets, kiosk/QR-flow og anden brugerinteraktion
- server-lag: auth, validation, redirects, origin guards, rate limiting og sikkerhedsheaders
- persistence-lag: Postgres via Prisma
- job/ops-lag: GeoJSON-prep, Jobindsats-import, follow-checks og supportkommandoer

Det offentlige standard-entrypoint er locale-ruten, fx `/da`.
Reception/kiosk-entrypoint er den samme rute med eksplicit kiosk-flag:

```text
/da?kiosk=1
```

Det er bevidst, så kiosk-specifik adfærd ikke påvirker normal mobil- eller desktopbrug.

### Startkommune

Kortet åbner på en startkommune, som en administrator vælger under **Admin → Kortstyring → Startkommune**. Indtil der er valgt en, er det Næstved. Valget styrer startvisning og zoom, nulstil-knappen og kioskens rejsetid (medmindre `KIOSK_TRAVEL_ORIGIN_LATITUDE` og `KIOSK_TRAVEL_ORIGIN_LONGITUDE` er sat).

Centreringen bruger kun kommunens store dele, så små øer (for eksempel Hesselø for Halsnæs) ikke trækker midten ud over havet. Vil man selv bestemme udsnittet, flytter og zoomer man kortet på forsiden som administrator og trykker **Gem som startvisning**. Visningen gemmes og bruges af alle skærme, også kiosken, og kan nulstilles under Kortstyring. Zoomen gemmes i forhold til skærmtypen, så telefon og stor skærm får hver deres passende udsnit.

En enkelt skærm kan få en anden start med `?focus=` og kommunens slug, for eksempel `/da?kiosk=1&focus=koge`. Linket vinder over administratorens valg, og den installerede kiosk-app husker det.

## Miljøvariabler

V1 kræver, at runtime-konfigurationen er eksplicit og ens på tværs af drift og QA.

Kritiske produktionsvariabler:

- `DATABASE_URL` for Postgres
- `APP_BASE_URL` som canonical origin for redirects, auth og QR-relaterede links
- `AUTH_SECRET` til signerede sessioner
- `SUPERADMIN_SETUP_SECRET` til engangs-setup af første superadmin
- `RESEND_API_KEY` til invitationsmails
- `MAIL_FROM` som afsenderadresse for transaktionsmails
- `MAIL_REPLY_TO` som valgfri svaradresse for transaktionsmails
- `FOLLOW_CHECK_SECRET` til operationel adgang til follow-check endpointet
- `JOBINDSATS_API_TOKEN` til import af Jobindsats-data

Se også `.env.example` og driftsnoterne i `docs/` for miljøspecifikke krav.

## Lokalt

Kør udviklingsserver:

```bash
npm run dev
```

Hvis `next dev` på din maskine vokser voldsomt i memory eller crasher med `JavaScript heap out of memory`, så brug webpack-baseret dev i stedet:

```bash
npm run dev:webpack
```

Det påvirker ikke production-builden. Det er kun en lokal fallback til mere stabil udvikling, hvis Next 16/Turbopack opfører sig dårligt på din maskine.

Kør på lokalnet til telefon-test:

```bash
npm run dev -- --hostname 0.0.0.0
```

Kør production-build lokalt:

```bash
npm run build
npm run start
```

Kør og test kiosk-entry lokalt:

```text
http://localhost:3000/da?kiosk=1
```

## PWA-noter

PWA-sporet er bevidst konservativt lige nu:

- `sw.js` hentes uden cache for at gøre opdateringer mere forudsigelige
- navigation går netværk-først med offline-fallback
- statiske PWA-assets caches eksplicit
- appen viser in-app besked ved offline-tilstand og når en ny version er klar

### Hvad der virker offline i øjeblikket

- offline fallback-side
- manifest og app-ikoner
- installeret app-shell kan stadig åbne fallback, hvis netværket mangler

### Hvad der ikke er endeligt afklaret endnu

- om selve kortskallen skal kunne åbne offline i betaen
- endelig iPhone standalone-QA
- fuld dokumentation af opdateringsflow mellem builds

## Kiosk-mode

Kiosk-mode er lavet til reception-touchskærme. Den slås til ved at åbne siden med `?kiosk=1`.

Skærmen er fælles, så **der kan ikke logges ind i kiosk-mode**:

- `?kiosk=1` markerer browseren med en cookie, så kiosk-mode også gælder efter navigation uden flaget
- en eksisterende session fjernes
- login, oprettelse, egne sider, admin og tilhørende API'er er spærret
- menuen viser hverken login, oprettelse eller fulgte kommuner

En browser frigives igen ved at åbne `/da?kiosk=0`. Det er nødvendigt, hvis `?kiosk=1` er blevet åbnet på en almindelig computer for at teste. Den gamle session kommer ikke tilbage.

Det betyder også:

- QR-handoff-card vises kun i kiosk-mode
- attract-mode og idle reset kører kun i kiosk-mode
- almindelig mobilversion får ikke automatisk idle reset eller QR-overlay
- QR peger på den normale locale-rute, så borgeren fortsætter på mobil uden kiosk-flag

Aktuel V1-adfærd i kiosk-mode:

- efter cirka `75` sekunders inaktivitet går forsiden i attract-mode
- attract-mode looper mellem op til `5` kommuner
- hver kommune vises i cirka `10` sekunder med skuffen åben
- første touch vækker skærmen og nulstiller tilbage til normal starttilstand

Det næste vigtige QA-punkt er stadig at verificere det faktiske kiosk-til-mobil-flow på en rigtig telefon.

## Admin-værktøjer

Admin er nu opdelt i selvstændige arbejdssider:

- `/{locale}/admin` for overblik og hurtige indgange
- `/{locale}/admin/home-map` for kortstyring og attract-mode-kommuner
- `/{locale}/admin/security` for sikkerhedshændelser
- `/{locale}/admin/app-texts` for frontend-systemtekster
- `/{locale}/admin/jobindsats-titles` for Jobindsats-titeloversættelser

### Systemtekster

Frontend-systemtekster kan redigeres direkte i databasen via `admin/app-texts`.

Det vigtige designprincip er:

- filbaserede dictionaries er stadig baseline
- databasen fungerer som runtime-override for godkendte frontend-grupper
- admin kan ikke redigere vilkårlige systemtekster, som kode afhænger af
- placeholders som `{municipality}` og `{industries}` valideres ved gem
- ændringer og reset bliver audit-logget

Se [docs/admin-system-text-workflow.md](docs/admin-system-text-workflow.md) for den fulde arbejdsgang.

## Fulgte kommuner

Fulgte kommuner gemmes **kun i den enkeltes browser** (`localStorage`). Der findes ingen borgerkonti: man kan ikke oprette sig, og serveren ved ikke, hvem der følger hvad. Kun medarbejdere har konti (inviteret af superadmin) og logger ind via det diskrete link i menuen. Browseren husker, hvilken version af en kommunes tal den sidst så, og sammenligner med de versioner, serveren offentliggør på `GET /api/municipality-versions`. Er de forskellige, markeres kommunen med Ny opdatering. Listen vises på `/{locale}/follows`, hvor man også kan rydde alle sine data. På kiosken er det slået fra, fordi flere deler skærmen.

## Follow checks (udfaset)

Afsnittet herunder beskriver den tidligere serverbaserede løsning og gælder ikke længere.

Fase 4A bruger et server-side snapshot af kommuneindholdet til at afgøre om en fulgt kommune har ændret sig.

### V1-felter der tæller som ændring

- kommune-teaser/profiltekst
- `totalJobs`
- topbrancher og deres rækkefølge/jobtal
- jobkort under kommunen fordelt på branche

Snapshotlaget er bevidst gjort generisk, så DST kan drive estimatdelen nu, og STAR senere kan drive jobdelen uden at ændre follow-modellen.

### Endpoint

`POST /api/follows/check`

Bruges til:

- at checke ét konkret follow
- at checke alle aktive follows i batch
- at drive et senere cron-job

### Autorisation

I production kræver endpointet enten:

- headeren `x-follows-check-secret` som matcher `FOLLOW_CHECK_SECRET`
- eller en aktiv admin-session

I lokal udvikling på `localhost` og `127.0.0.1` er endpointet åbent for at gøre QA nemmere.

### Eksempler

Batch-check af alle aktive follows lokalt:

```bash
curl -X POST http://localhost:3000/api/follows/check
```

Batch-check med limit:

```bash
curl -X POST "http://localhost:3000/api/follows/check?limit=5"
```

Check af ét follow:

```bash
curl -X POST http://localhost:3000/api/follows/check \
  -H "Content-Type: application/json" \
  -d "{\"followId\":\"<follow-id>\"}"
```

Production-eksempel med secret:

```bash
curl -X POST https://your-domain.example/api/follows/check \
  -H "x-follows-check-secret: $FOLLOW_CHECK_SECRET"
```

### Forventet adfærd

- første kørsel initialiserer baseline og sætter `lastResultHash`
- næste kørsel uden ændringer opdaterer kun `lastCheckedAt`
- en ændring sætter ny hash og markerer followet som ulæst via `lastNotifiedAt`
- åbning af kommuneprofil eller `Markér som set` nulstiller ulæst status i v1

## QA-flow for Fase 4A

### 1. Baseline

1. Log ind.
2. Følg en kommune.
3. Kør `POST /api/follows/check`.
4. Gå til `/da/follows`.

Forventet resultat:

- `Sidst tjekket` vises
- ingen `Ny opdatering` endnu

### 2. Ingen ændring

1. Kør `POST /api/follows/check` igen uden at ændre data.
2. Gå til `/da/follows`.

Forventet resultat:

- `Sidst tjekket` opdateres
- stadig ingen `Ny opdatering`

### 3. Ændret snapshot

Lav en kontrolleret ændring i en kommune, fx:

- ændr teaser
- ændr jobCount i en topbranche
- ændr rækkefølge i top-3 brancher

Kør derefter `POST /api/follows/check` igen.

Forventet resultat:

- `/da/follows` viser `Ny opdatering`
- åbning af kommuneprofil nulstiller status
- `Markér som set` nulstiller også status

## Kvalitetschecks

```bash
npm run check:encoding
npm run lint
npx tsc --noEmit
npm run build
```
