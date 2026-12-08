# Home Inventory Mobile

App mobile nativa per iOS e Android basata su Expo e React Native. Usa le API REST esistenti di Home Inventory; non include né duplica il backend. Questo progetto è un repository autonomo.

## Funzioni

- Accesso con le credenziali del backend e token custodito in SecureStore.
- Consultazione e ricerca per articolo negli inventari e nelle checklist, con contenitori corrispondenti e articoli trovati raggruppati sotto ciascuno.
- Creazione, rinomina ed eliminazione di inventari e checklist.
- Ricerca degli elementi per nome, descrizione o barcode.
- Ordinamento per nome, data, quantità e numero elementi, con direzione configurabile e criteri checklist coerenti con il frontend.
- Quantità inventario a zero in fondo e attenuata; checklist con checkbox 0 da completare / 1 completato.
- Creazione e modifica degli elementi con campi metadato e barcode manuali o letti dalla fotocamera; swipe a sinistra per clonare/modificare e a destra per eliminare; modifica rapida delle quantità inventario.
- Navigazione a schede sempre visibile anche nel dettaglio di inventario o checklist.
- Tema chiaro, scuro o di sistema selezionabile nel profilo.
- Profilo account e uscita con revoca locale della sessione.

## Avvio

1. Installa Node.js (versione `22.13+`) e la versione corrente di Expo Go dall’App Store.
2. Copia `.env.example` in `.env` e imposta `EXPO_PUBLIC_API_URL` con l’URL pubblico del backend seguito da `/api` (ad esempio `https://inventario.example.com/api`). In locale, usa l’indirizzo IP LAN del computer: `localhost` sul telefono punta al telefono.
3. `npm install`
4. Su iPhone fisico, accedi con lo stesso account Expo in Expo Go e nella CLI (`npx expo login`). Collega iPhone e computer alla stessa rete Wi-Fi, esegui `npx expo start --lan -c` e scansiona il QR code con Expo Go. Se necessario, abilita l’accesso alla rete locale per Expo Go nelle impostazioni iOS. In alternativa usa `npm run ios` / `npm run android` con i rispettivi toolchain nativi. Il progetto usa Expo SDK 58.

Il login usa `POST /auth/login` con form URL encoded; i dati vengono letti e aggiornati tramite `/inventory`, `/checklist` e `/item`. Tutte le richieste protette inviano `Authorization: Bearer …`.

## HTTPS locale su iPhone

Se il backend usa il certificato locale generato dal Compose, iOS deve fidarsi della CA e il certificato server deve includere l’IP in `EXPO_PUBLIC_API_URL` dentro `TLS_HOSTS` nel `.env` root del repository backend. Dopo aver aggiornato `TLS_HOSTS`, ricrea il servizio frontend con `docker compose -f docker-compose-dev.yml up -d frontend`.

Per installare la CA su iPhone, esporta solo il certificato pubblico dal repository backend:

```bash
docker cp inventory-frontend:/var/lib/frontend-tls/ca/cert.pem ./home-inventory-ca.crt
```

Trasferisci il file `.crt` all’iPhone, installa il profilo da Impostazioni e abilita l’attendibilità completa in **Impostazioni → Generali → Info → Impostazioni attendibilità certificati**. Non esportare né condividere la chiave privata della CA. In alternativa, configura un certificato HTTPS pubblicamente attendibile.

## Note

Le API sono dietro il prefisso `/api` in deployment standard. Per sviluppo diretto con Uvicorn configurare l’URL base in modo coerente con il `root_path` del backend. L’aggiunta di elementi usa un modulo compatibile con iOS e Android.
