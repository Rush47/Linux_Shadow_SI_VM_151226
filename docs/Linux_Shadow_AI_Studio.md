# Linux_Shadow — uruchomienie w Google AI Studio

Instrukcja dotyczy aktualnej wersji **Double VPN + konsola ROOT** z gałęzi `main`. Stan dokumentacji: 15 grudnia 2026 r. AI Studio Build udostępnia środowisko React/Node.js i import z GitHub, a nie pełny system Debian ani nieograniczony dostęp root.

## 1. Przygotowanie

1. Zaloguj się do [Google AI Studio](https://aistudio.google.com/) i na właściwe konto GitHub.
2. Jeśli masz otwartą wcześniejszą aplikację, zabezpiecz nieopublikowane zmiany przez eksport ZIP. Nie nadpisuj `main` starszym projektem.
3. Otwórz Build, wybierz aplikację webową, przy polu poleceń wybierz **Add files (+) → Import from GitHub**.
4. Autoryzuj integrację Google AI Studio z GitHub wyłącznie dla potrzebnego repozytorium.
5. Wybierz `Rush47/Linux_Shadow_SI_VM_151226` i gałąź `main` (jeśli wybór gałęzi jest dostępny; w przeciwnym razie sprawdź, czy importowana jest domyślna gałąź main). Zweryfikuj commit w panelu GitHub i w zakładce Code.
6. Nadaj aplikacji nazwę `Linux_Shadow`. Nie używaj opcji tworzenia innego repozytorium.

## 2. Konfiguracja środowiska

Przejdź do Settings → Secrets i ustaw `SVL_TOKEN_OPERATOR` na silną losową wartość wygenerowaną w prywatnym terminalu lokalnym przez `npm run token:operator -- --generate` (po instalacji zależności). Zapisz/Apply changes. Nie wpisuj sekretu w prompt, frontend, pliki śledzone przez Git ani zmienne `VITE_*`.

Backend używa:
- `PORT`: port przydzielony przez środowisko; domyślnie 3000.
- `HOST`: domyślnie `127.0.0.1`. Zmiana na `0.0.0.0` może być potrzebna do komunikacji z wewnętrznym proxy platformy, ale tylko w zweryfikowanym, odizolowanym środowisku bez publicznego dostępu.
- `SVL_TOKEN_OPERATOR`: zalecany dla AI Studio jako prywatny sekret. Jeśli pusty, serwer generuje prywatny token na dysku hosta, nie otwiera dostępu bez logowania. Nie odczytuj tokena poprzez logi AI Studio.
- `SHADOW_INTERNAL_CIDRS`: dokładna lista zaufanych podsieci IPv4, jeśli środowisko wymaga połączenia z wewnętrznego proxy. Nie używaj `0.0.0.0/0`. Adresy IPv6 inne niż loopback nie są obsługiwane przez aktualny parser CIDR.

Nie potrzeba klucza Gemini, OpenAI ani GitHub PAT do działania aktualnego panelu. Integracja repozytorium w AI Studio korzysta z osobnej autoryzacji GitHub.

## 3. Uruchomienie i weryfikacja

AI Studio może automatycznie instalować zależności i uruchamiać podgląd. Jeżeli platforma pozwala wybrać Node.js, użyj wspieranej linii LTS zgodnej z Vite 8 (22.12+, 24 lub 26). CI sprawdza te linie osobno; nie wymuszaj zmiany wersji dostarczanej przez platformę bez weryfikacji podglądu. Jeżeli środowisko udostępnia polecenia uruchomieniowe, użyj istniejącego manifestu pakietu:

```bash
bun install --frozen-lockfile
bun run lint
bun run test
bun run build
bun audit
npm start
```

Jeśli Bun nie jest dostępny, zastosuj `npm ci` oraz `npm run check`. Sekrety i port muszą być przekazane do procesu serwera przez środowisko. Wbudowany skrypt `start` uruchamia `Linux_Shadow_server.ts`. W trybie produkcyjnym z istniejącym `dist/` Express serwuje zbudowaną aplikację, bez zależności od serwera HMR.

Najpierw potwierdź w logach rzeczywisty adres i port procesu oraz odpowiedź z lokalnego `GET /api/health`. Potem sprawdź panel, logowanie i odczyt polityki. Po zmianie endpointów sprawdź, czy aplikacja zapisała stan. To nie jest test rzeczywistego połączenia WireGuard/OpenVPN.

### Polecenie dla asystenta Build — bez przebudowy projektu

```text
Pracuj wyłącznie na aktualnym repozytorium Rush47/Linux_Shadow_SI_VM_151226,
gałąź main. Nazwa produktu: Linux_Shadow. Wczytaj istniejące pliki bez
tworzenia nowej aplikacji ani przywracania usuniętych modułów. Zachowaj
standardowe pliki konfiguracyjne i prefiks Linux_Shadow_ w plikach własnych.
Zainstaluj zależności z lockfile, sprawdź lint, testy i build, uruchom
Linux_Shadow_server.ts przez npm start z portem środowiska. Sekret
SVL_TOKEN_OPERATOR ma pochodzić wyłącznie z Settings > Secrets. Nigdy nie
wyświetlaj sekretów. Nie wyłączaj ograniczenia sieci wewnętrznej,
uwierzytelniania, CSP, ani nie ustawiaj 0.0.0.0/0. Jeśli podgląd jest
zablokowany, podaj rzeczywistą przyczynę z logów i zakończ bez osłabiania
zabezpieczeń. Nie deklaruj działającego tunelu VPN bez testu hosta.
Nie nadpisuj GitHub starszymi snapshotami. Przed synchronizacją pokaż diff.
```

## 4. Podgląd — istotne ograniczenia

Serwer używa gotowego dist i nie uruchamia middleware Vite, watchera ani HMR. `npm start` i `npm run dev` budują raz przed startem; `npm run preview` uruchamia istniejący build. Brak pliku JS/CSS daje 404, a nie HTML. Frontend pokazuje komunikat awaryjny zamiast automatycznie odświeżać stronę.

W prywatnym, zaufanym środowisku AI Studio ustaw zmienną `SHADOW_PREVIEW_ORIGINS=https://aistudio.google.com` (jeśli rzeczywiste ramki nadrzędne mają inne adresy, dodaj wyłącznie dokładne, zweryfikowane origin HTTPS, oddzielone przecinkiem). Domyślnie osadzanie pozostaje zablokowane. Weryfikuj logi i konsolę przeglądarki. Jeśli proxy wymaga nasłuchu na wszystkich interfejsach kontenera, ustaw HOST=0.0.0.0 wyłącznie w prywatnym środowisku. Nie zmieniaj przydzielonego PORT. Nie dodawaj szerokich CIDR, trust proxy ani wildcard do CSP. Uwierzytelnianie pozostaje obowiązkowe.

Jeśli problem pozostaje, sprawdź osobną kartę podglądu i /api/health, kod HTTP plików JS/CSS, błędy iframe i logi platformy. Nie uruchamiaj automatycznych pętli restartu. Bez dostępu do rzeczywistej instancji nie można potwierdzić zgodności proxy AI Studio.

## 5. Synchronizacja GitHub

W Settings → GitHub sprawdź konto, repozytorium oraz gałąź. Wbudowana integracja AI Studio obsługuje pobieranie i wysyłanie zmian oraz rozwiązywanie konfliktów. Przed edycją pobierz aktualny kod, przed wysłaniem obejrzyj diff, a po wysłaniu potwierdź commit i wyniki Actions. Nie zakładaj automatycznej synchronizacji w czasie rzeczywistym; nie jest ona implementowana w obecnym backendzie Linux_Shadow. Gdy import lub połączenie nie działa, zapisz ZIP, sprawdź uprawnienia integracji i zaimportuj istniejące repozytorium ponownie zamiast tworzyć jego kopię.

## 6. Rozwiązywanie problemów

| Objaw | Co sprawdzić |
|---|---|
| Biały podgląd | logi procesu, build, port, CSP iframe, host proxy |
| 403 | poświadczenie lub adres sieciowy; nie omijaj kontroli |
| 410 | wywołano wyłączone API; w main nie ma MCP ani czatu |
| 401 podczas logowania | wartość SVL_TOKEN_OPERATOR w środowisku serwera |
| Nieaktualny kod | aktualna gałąź, commit, import i stan synchronizacji |
| VPN pokazuje aktywny | to stan polityki aplikacji, nie pomiar hosta |

## Źródła

- [Google AI for Developers: Build apps in Google AI Studio](https://ai.google.dev/gemini-api/docs/aistudio-build-mode) — oficjalny opis Build, GitHub i sekretów (sprawdzony 15.12.2026).
- [README projektu](../README.md) i [architektura](Linux_Shadow_Architecture.md).

Konsola ROOT wymaga osobnego, zweryfikowanego wykonawcy VM; [konfiguracja](Linux_Shadow_ROOT.md). Sam podgląd AI Studio go nie zapewnia.

Jeżeli używasz dedykowanego launchera VM, skonfiguruj także SHADOW_ROOT_EXECUTOR_SHA256 i oddzielny SHADOW_ROOT_OPERATOR_TOKEN w Secrets. Bez jawnego CIDR dostęp jest ograniczony do loopback; jeśli zaufany proxy AI Studio wymaga dostępu z innego adresu, dodaj tylko jego zweryfikowany zakres. Nie wyłączaj uwierzytelniania ani pinu launchera.
