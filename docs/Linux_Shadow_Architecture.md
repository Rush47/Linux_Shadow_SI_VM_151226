# Linux_Shadow — architektura i API

## Komponenty aktualnego main

| Plik | Odpowiedzialność |
|---|---|
| `Linux_Shadow_server.ts` | Express, sesje operatora, filtrowanie sieci, API, serwowanie wyłącznie gotowego dist |
| `server.ts` | zgodnościowy punkt wejścia importujący właściwy serwer |
| `src/Linux_Shadow_main.tsx` | uruchomienie React |
| `src/Linux_Shadow_App.tsx` | logowanie, dwa węzły, podgląd polityki |
| `src/Linux_Shadow_RootConsole.tsx` | konsola i raporty ROOT |
| `src/core/Linux_Shadow_rootExecutor.ts` | kontrakt izolowanego wykonawcy |
| `src/Linux_Shadow_index.css` | warstwa stylów |
| `src/core/Linux_Shadow_doubleVpnGuard.ts` | reguły polityki Double VPN |
| `src/core/Linux_Shadow_doubleVpnGuard.test.ts` | testy reguł |
| `src/core/Linux_Shadow_serverSecurity.ts` | sprawdzanie poświadczenia i adresu IP |
| `src/core/Linux_Shadow_clientShieldSession.ts` | sesja klienta w pamięci |
| `src/types/Linux_Shadow_transmission.ts` | typy polityki Double VPN |
| `data/vm-transmission-state.json` | lokalny stan w czasie działania |

Przepływ: przeglądarka → kontrola adresu źródłowego → API Express → sesja operatora → walidacja polityki → zapis JSON. Nie ma backendu VPN ani wywołań systemowych konfigurujących tunele.

## API

| Metoda i ścieżka | Funkcja |
|---|---|
| GET /api/health | informacja o działaniu serwera |
| POST /api/security/shield/session | tworzy sesję (godzina); wymaga Bearer token lub x-admin-token |
| DELETE /api/security/shield/session | unieważnia bieżącą sesję operatora |
| GET /api/state | odczyt stanu, wymaga sesji |
| POST /api/vm/double-vpn | aktualizacja polityki, wymaga sesji |
| POST /api/vm/root/execute | konsola VM, ponowne uwierzytelnienie i potwierdzenie |
| pozostałe /api i /v1 | HTTP 410, wyłączone |

Sesja przekazywana jest w `X-Shadow-Session` (lub Bearer token sesji). Błędne poświadczenie przy logowaniu: 401. Brak uprawnień lub dozwolonego adresu: 403. Nieprawidłowa aktualizacja: 400. Sesje pozostają w pamięci procesu, wygasają po godzinie i nie przetrwają restartu. Uwierzytelnianie jest obowiązkowe. SVL_TOKEN_OPERATOR (lub legacy SHADOW_ADMIN_TOKEN) ma pierwszeństwo; przy braku sekretów serwer automatycznie generuje trwały prywatny token. Token nie jest zwracany przez endpointy przed logowaniem.

Przykład treści aktualizacji (wyłącznie ilustracja formatu, bez sekretów):
```json
{"hop1":{"endpoint":"vpn-entry.example:51820","protocol":"WireGuard"},"hop2":{"endpoint":"vpn-exit.example:51820","protocol":"WireGuard"}}
```

## Semantyka Double VPN

Dozwolony stan polityki wymaga trybu double-vpn, dwóch hopów oznaczonych connected i różnych endpointów. Dostępne protokoły w formularzu: WireGuard i OpenVPN-DCO. Endpointy są zapisanymi wartościami, nie wykrytymi połączeniami. Domyślne hosty i opóźnienia są przykładami inicjalizacyjnymi. Przycisk przywracania polityki ustawia connected na true, ale nie nawiązuje fizycznego tunelu. Znacznik lastVerifiedAt odnosi się do oceny reguł, nie do pomiaru sieci.

## Weryfikacja i wersje

CI: lint, testy, build, Bun Audit, OSV, Gitleaks i CodeQL. Uruchomienie na docelowym hoście wymaga osobnego testu. Obecny main nie realizuje wcześniejszych modułów AI/MCP ani automatycznego pull/push GitHub; starszy pełny projekt zachowano na gałęzi `linux-shadow-branding`. Wbudowany mechanizm GitHub w AI Studio jest usługą zewnętrzną, a nie częścią tego backendu.
