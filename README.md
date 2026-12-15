# Linux_Shadow — Double VPN

Aktualna gałąź `main` zawiera panel WWW do konfiguracji i odczytu **polityki Double VPN**. To aplikacja React + TypeScript z backendem Node.js/Express i Vite; nie jest to obraz ISO, pełny system Linux, rzeczywisty klient WireGuard ani maszyna wirtualna.

> **Zakres:** obecna wersja została wcześniej ograniczona do Double VPN. Czat AI, terminal root, MCP, agenci, modele AI, RAID i wewnętrzny silnik synchronizacji GitHub nie są dostępne w aktualnym `main`. Pełną wcześniejszą wersję zachowano osobno na [linux-shadow-branding](https://github.com/Rush47/Linux_Shadow_SI_VM_151226/tree/linux-shadow-branding). Nie scalaj tej gałęzi automatycznie z aktualnym panelem.

## Uruchomienie lokalne — Debian 13 / Linux

Wymagania: Git, Node.js 22.12+ (zalecana wspierana wersja LTS zgodna z Vite 8), npm lub Bun. Nie uruchamiaj aplikacji jako root. Potrzebny jest dostęp do rejestru pakietów podczas instalacji.

```bash
git clone --branch main https://github.com/Rush47/Linux_Shadow_SI_VM_151226.git Linux_Shadow
cd Linux_Shadow
node --version
npm --version
umask 077
cp .env.example .env
chmod 600 .env
```

Ustaw silny losowy token administratora w lokalnym pliku `.env` (np. wygeneruj go poleceniem `openssl rand -hex 32` i wklej prywatnie do pliku). Nie publikuj tokena w GitHub, logach ani rozmowach. Przykład konfiguracji bez rzeczywistej wartości sekretu:

```dotenv
HOST=127.0.0.1
PORT=3000
SHADOW_ADMIN_TOKEN=UZUPELNIJ_WLASNY_TOKEN
SHADOW_INTERNAL_CIDRS=127.0.0.1/32
```

Instalacja i weryfikacja z Bun (ścieżka zgodna z CI):

```bash
bun install --frozen-lockfile
bun run lint
bun run test
bun run build
bun audit
```

Alternatywnie: `npm ci`, `npm run check`, `npm audit`. Uruchomienie z jawnym wczytaniem pliku środowiskowego przez Node.js:

```bash
NODE_ENV=production node --env-file=.env --import tsx Linux_Shadow_server.ts
```

Otwórz http://127.0.0.1:3000 i podaj token administratora. W drugim terminalu:

```bash
curl -fsS http://127.0.0.1:3000/api/health
```

Oczekiwany JSON: `{"ok":true,"service":"double-vpn","enabled":true}`. Jest to kontrola działania aplikacji, nie tunelu VPN. Samo `npm run dev` lub `npm start` nie zapewnia wczytania `.env`; przed użyciem tych skryptów przekaż zmienne środowiskowe procesowi.

## Google AI Studio

Pełny przewodnik: [Linux_Shadow_AI_Studio.md](docs/Linux_Shadow_AI_Studio.md). Importuj **istniejące** repozytorium i aktualną gałąź `main`; nie generuj aplikacji od nowa i nie przywracaj modułów z innej gałęzi. Podgląd AI Studio może być zablokowany przez aktualne ograniczenia sieciowe lub CSP. Nie osłabiaj zabezpieczeń na potrzeby podglądu.

## Dokumentacja

- [Google AI Studio — import, Secrets, podgląd, synchronizacja](docs/Linux_Shadow_AI_Studio.md)
- [Instalacja, konfiguracja i eksploatacja](docs/Linux_Shadow_Deployment.md)
- [Architektura, API i zakres funkcji](docs/Linux_Shadow_Architecture.md)
- [Polityka bezpieczeństwa i ograniczenia](SECURITY.md)
- [Historyczna dokumentacja Generative UI](docs/Linux_Shadow_generative-ui.md) — nie dotyczy obecnego panelu.

## Branding

Oficjalna nazwa produktu: **Linux_Shadow**. Własne pliki: prefiks `Linux_Shadow_`, z zachowaniem rozszerzeń. Identyfikator pakietu npm pozostaje `linux-shadow-si-vm` (format nazw pakietów npm). Standardowe nazwy narzędzi (`package.json`, `bun.lock`, `package-lock.json`, `index.html`, `tsconfig.json`, `vite.config.ts`, `metadata.json`, `.github`, `.env.example`) i zgodnościowy `server.ts` pozostają bez zmian. Repozytorium: [Rush47/Linux_Shadow_SI_VM_151226](https://github.com/Rush47/Linux_Shadow_SI_VM_151226).

## Status bezpieczeństwa

Domyślnie serwer nasłuchuje na loopback. W aktualnej implementacji brak `SHADOW_ADMIN_TOKEN` powoduje dopuszczenie sesji bez sprawdzania tokena, dlatego **zawsze ustaw sekret przed uruchomieniem**. Nie wystawiaj panelu publicznie. Stan `connected`, `tunnelActive`, opóźnienia i `lastVerifiedAt` opisują stan polityki w aplikacji, a nie zweryfikowane parametry rzeczywistego połączenia. `Kill Switch` nie jest zaporą sieciową systemu operacyjnego.

Kod i wyniki GitHub Actions nie potwierdzają działania na konkretnym hoście ani w AI Studio.
