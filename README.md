# Linux_Shadow — panel operatora

Aktualna gałąź `main` zawiera panel WWW do konfiguracji **polityki Double VPN** oraz konsolę ROOT z raportami dla dedykowanego wykonawcy VM. To aplikacja React + TypeScript z backendem Node.js/Express 5 i Vite; nie jest to obraz ISO, pełny system Linux, rzeczywisty klient WireGuard ani maszyna wirtualna.

> **Zakres:** obecna wersja obejmuje Double VPN i konsolę ROOT z zewnętrznym wykonawcą. Czat AI, MCP, agenci, modele AI, RAID i wewnętrzny silnik synchronizacji GitHub nie są dostępne w aktualnym `main`. Pełną wcześniejszą wersję zachowano osobno na [linux-shadow-branding](https://github.com/Rush47/Linux_Shadow_SI_VM_151226/tree/linux-shadow-branding). Nie scalaj tej gałęzi automatycznie z aktualnym panelem.

Panel operatora: stan polityki, dwa węzły, jawny zapis zmian, ręczne odświeżenie i wylogowanie. Brak automatycznego odświeżania; ręczny odczyt telemetrii WireGuard przez dedykowanego wykonawcę VM. Układ automatycznie dostosowuje się do szerokości podglądu: jedna kolumna na telefonie, dwie kolumny na dużym ekranie, większe kontrolki dotykowe i ograniczona wysokość wyjścia konsoli.

## Uruchomienie lokalne — Debian 13 / Linux

Wymagania: Git, Node.js 22.12+ (preferowane linie LTS 22, 24 lub 26; zgodność każdej sprawdza CI), npm lub Bun. Nie uruchamiaj aplikacji jako root. Potrzebny jest dostęp do rejestru pakietów podczas instalacji.

```bash
git clone --branch main https://github.com/Rush47/Linux_Shadow_SI_VM_151226.git Linux_Shadow
cd Linux_Shadow
node --version
npm --version
umask 077
cp .env.example .env
chmod 600 .env
```

Pozostaw `SVL_TOKEN_OPERATOR` pusty, aby automatycznie wygenerować token przy pierwszym uruchomieniu. W prywatnym terminalu po instalacji zależności wykonaj `npm run token:operator` i przepisz wyświetloną wartość do formularza logowania. Token ma 32 losowe znaki hex i ustaloną końcówkę. Nie publikuj go w GitHub, logach ani rozmowach. Możesz także ustawić własny sekret; dotychczasowe sekrety nie są automatycznie modyfikowane. Przykład konfiguracji bez rzeczywistej wartości sekretu:

```dotenv
HOST=127.0.0.1
PORT=3000
SVL_TOKEN_OPERATOR=
SHADOW_INTERNAL_CIDRS=127.0.0.1/32
```

Instalacja i weryfikacja z Bun (ścieżka zgodna z CI):

```bash
bun install --frozen-lockfile
bun run lint
bun run test
bun run build
bun run test:preview
bun audit
```

Alternatywnie: `npm ci`, `npm run check`, `npm audit`. CI sprawdza oba lockfile na Node.js 22, 24 i 26 oraz faktyczne pliki HTML/JS/CSS gotowego dist przez lokalny serwer HTTP. Test nie zastępuje testu przeglądarki ani rzeczywistej instancji AI Studio. Uruchomienie z jawnym wczytaniem pliku środowiskowego przez Node.js:

```bash
NODE_ENV=production node --env-file=.env --import tsx Linux_Shadow_server.ts
```

Otwórz http://127.0.0.1:3000 i podaj token administratora. W drugim terminalu:

```bash
curl -fsS http://127.0.0.1:3000/api/health
```

Oczekiwany JSON: `{"ok":true,"service":"double-vpn","enabled":true}`. Jest to kontrola działania aplikacji, nie tunelu VPN. `npm run dev` i `npm start` budują frontend raz przed uruchomieniem serwera i wczytują .env, jeśli istnieje. `npm run preview` uruchamia istniejący dist bez przebudowy. Nie ma Vite HMR ani automatycznego przeładowywania.

## Google AI Studio

Pełny przewodnik: [Linux_Shadow_AI_Studio.md](docs/Linux_Shadow_AI_Studio.md). Importuj **istniejące** repozytorium i aktualną gałąź `main`; nie generuj aplikacji od nowa i nie przywracaj modułów z innej gałęzi. Podgląd AI Studio może być zablokowany przez aktualne ograniczenia sieciowe lub CSP. Nie osłabiaj zabezpieczeń na potrzeby podglądu.

## Dokumentacja

- [Google AI Studio — import, Secrets, podgląd, synchronizacja](docs/Linux_Shadow_AI_Studio.md)
- [Instalacja, konfiguracja i eksploatacja](docs/Linux_Shadow_Deployment.md)
- [Architektura, API i zakres funkcji](docs/Linux_Shadow_Architecture.md)
- [Polityka bezpieczeństwa i ograniczenia](SECURITY.md)

## Branding

Oficjalna nazwa produktu: **Linux_Shadow**. Własne pliki: prefiks `Linux_Shadow_`, z zachowaniem rozszerzeń. Identyfikator pakietu npm pozostaje `linux-shadow-si-vm` (format nazw pakietów npm). Standardowe nazwy narzędzi (`package.json`, `bun.lock`, `package-lock.json`, `index.html`, `tsconfig.json`, `vite.config.ts`, `metadata.json`, `.github`, `.env.example`) i zgodnościowy `server.ts` pozostają bez zmian. Repozytorium: [Rush47/Linux_Shadow_SI_VM_151226](https://github.com/Rush47/Linux_Shadow_SI_VM_151226).

## Status bezpieczeństwa

Domyślnie serwer nasłuchuje na loopback. Brak `SVL_TOKEN_OPERATOR` i legacy `SHADOW_ADMIN_TOKEN` powoduje automatyczne utworzenie prywatnego tokena w `data/Linux_Shadow_operator-token` (0600), a nie pominięcie uwierzytelniania. Nie wystawiaj panelu publicznie. Nie ma przykładowych endpointów, fikcyjnych opóźnień ani automatycznego oznaczania tunelu jako aktywnego. Odczyt WireGuard wymaga konfiguracji wykonawcy i nazw interfejsów. Handshake nie dowodzi podwójnego routingu ani zapory. `Kill Switch` nie jest zaporą sieciową systemu operacyjnego.

Kod i wyniki GitHub Actions nie potwierdzają działania na konkretnym hoście ani w AI Studio.

## Konsola ROOT

[Konfiguracja wykonawcy VM i raportów](docs/Linux_Shadow_ROOT.md). Konsola jest domyślnie nieaktywna wykonawczo; brak konfiguracji nie powoduje uruchamiania na hoście aplikacji.

[Odczyt rzeczywistego stanu Mitek_1](docs/Linux_Shadow_Mitek1.md).

Dodatkowe zabezpieczenia: domyślny dostęp tylko z loopback, prywatny atomowy zapis stanu, odrębny token ROOT i pin SHA-256 wykonawcy VM. Instrukcje w [Linux_Shadow_ROOT.md](docs/Linux_Shadow_ROOT.md) i [SECURITY.md](SECURITY.md).

Kontrola łańcucha dostaw: `npm run verify:locks`. CI używa przypiętych wersji GitHub Actions i Bun oraz instaluje pakiety bez skryptów instalacyjnych. Oba lockfile muszą być aktualizowane jednocześnie.

Serwer publikuje migawkę produkcyjnego HTML i JS/CSS z chwili uruchomienia. Dodatkowe pliki (np. mapy źródeł) nie są serwowane; przebudowa wymaga restartu. Limity API opisano w SECURITY.md.
