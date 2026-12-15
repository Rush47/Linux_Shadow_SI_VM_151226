# Linux_Shadow — instalacja, konfiguracja i eksploatacja

## Wymagania

Git, Node.js 22.12+ oraz npm; alternatywnie Bun do instalacji i testów. Użyj zwykłego użytkownika systemowego. Nie instaluj i nie uruchamiaj niezweryfikowanego kodu jako root. Aplikacja nie wymaga Docker, uprawnień do /dev/net/tun ani osobnego serwera bazy danych.

```bash
git clone --branch main https://github.com/Rush47/Linux_Shadow_SI_VM_151226.git Linux_Shadow
cd Linux_Shadow
umask 077
cp .env.example .env
chmod 600 .env
```

W pliku .env pozostaw SVL_TOKEN_OPERATOR pusty, aby generował się automatycznie, i ustaw HOST=127.0.0.1. Po instalacji zależności wykonaj w prywatnym terminalu `npm run token:operator` i przepisz wyświetloną wartość do logowania. Ustaw PORT=3000 lub inny wolny port. Nie kopiuj wartości z przykładu jako rzeczywistego tokena. Plik .env jest ignorowany przez Git.

```bash
bun install --frozen-lockfile
bun run check
bun audit
NODE_ENV=production node --env-file=.env --import tsx Linux_Shadow_server.ts
```

`bun run check` wywołuje lint, testy i kompilację przez skrypty npm z package.json. Jeżeli używasz npm, zamiennie wykonaj `npm ci`, `npm run check`, `npm audit`. Przeglądarka: http://127.0.0.1:3000. Polecenie Ctrl+C zatrzymuje proces na pierwszym planie. W trybie deweloperskim można uruchomić tę samą komendę Node bez NODE_ENV=production; kod preferuje dist, jeśli istnieje i ENABLE_HMR nie jest true. Konfiguracja Vite wyłącza HMR i WebSocket.

## Zmienne środowiskowe

| Nazwa | Domyślnie | Znaczenie |
|---|---|---|
| HOST | 127.0.0.1 | adres nasłuchu; nie wystawiaj publicznie |
| PORT | 3000 | port HTTP |
| SVL_TOKEN_OPERATOR | automatyczny | prywatny token operatora; legacy SHADOW_ADMIN_TOKEN jest obsługiwany |
| SHADOW_INTERNAL_CIDRS | prywatne zakresy IPv4 | ustaw wąską listę zaufanych źródeł; loopback zawsze dozwolony |
| NODE_ENV | zależne od środowiska | production preferuje dist |
| ENABLE_HMR | brak | wpływa na wybór dist; sam HMR pozostaje wyłączony |

Nie ma obsługi pliku .env automatycznie przez sam skrypt start; używaj flagi Node --env-file lub bezpiecznego przekazywania środowiska przez platformę.

## Dane i aktualizacje

Stan lokalny: `data/vm-transmission-state.json`; tworzony po zapisie polityki. Katalog data/ jest ignorowany przez Git. Przed aktualizacją zatrzymaj aplikację, wykonaj prywatną kopię .env i danych, sprawdź status:

```bash
git status
git pull --ff-only origin main
bun install --frozen-lockfile
bun run check
```

Nie wykonuj reset --hard ani force push przy zmianach lokalnych. Wznów uruchomienie zgodnie z instrukcją. W środowisku preview dane mogą być ulotne; trwałość nie jest gwarantowana. Aktualny kod zapisuje stan jako plik JSON i nie zapewnia wieloinstancyjnej synchronizacji.

## Bezpieczny dostęp z innego urządzenia

Preferuj lokalny dostęp lub uwierzytelniony tunel SSH do zaufanego hosta, jeśli taki host jest już skonfigurowany. Przykład z klienta (podstaw własny host i konto): `ssh -L 3000:127.0.0.1:3000 operator@twoj-host`. Nie włączaj publicznego nasłuchu dla panelu. Dostęp przez reverse proxy i HTTPS wymaga odrębnej konfiguracji zaufanych adresów, kontroli dostępu i testów. Nie opieraj ochrony na samym napisie Double VPN.

## Diagnostyka

```bash
curl -fsS http://127.0.0.1:3000/api/health
git rev-parse --short HEAD
git status --short
```

Sprawdź log procesu, status HTTP, lokalny port oraz stan tokena bez ujawniania jego wartości. Dla testów CI przejdź do [GitHub Actions](https://github.com/Rush47/Linux_Shadow_SI_VM_151226/actions). Status CI jest dowodem tylko w zakresie konkretnej wersji i wykonanych testów. Nie potwierdza konfiguracji rzeczywistego VPN ani hosta.

## Token operatora

Automatyczny token ma 32 losowe znaki hex i stałą końcówkę, jest zapisany w `data/Linux_Shadow_operator-token` (0600) i zachowywany po restarcie. Polecenie `npm run token:operator -- --generate` tworzy nową wartość do prywatnego Secrets, nie zmienia bieżącego tokena. Aby zmienić token plikowy, zatrzymaj aplikację, bezpiecznie usuń stary plik i uruchom ponownie. Nie wykonuj tego w publicznych logach ani współdzielonym terminalu.
