# Linux_Shadow — polityka bezpieczeństwa

Zgłaszaj podejrzane podatności prywatnie właścicielowi repozytorium. Nie umieszczaj aktywnych poświadczeń, kluczy, tokenów ani danych infrastruktury w publicznych zgłoszeniach.

## Aktualny zakres

Main zawiera panel polityki Double VPN. Nie zawiera MCP, czatu AI ani własnej automatycznej synchronizacji GitHub. Panel nie jest rzeczywistą zaporą, klientem VPN ani dowodem szyfrowania połączenia.

## Wymagania operacyjne i znane ograniczenia

- Uwierzytelnianie jest obowiązkowe. SVL_TOKEN_OPERATOR ma pierwszeństwo przed legacy SHADOW_ADMIN_TOKEN; jeśli oba są puste, serwer tworzy losowy token w prywatnym pliku data/Linux_Shadow_operator-token (0600). Odczyt wyłącznie w prywatnym terminalu: npm run token:operator. Nie udostępniaj tokena na ekranie logowania, przez API ani logi. Stała końcówka nie zastępuje losowej części.
- Domyślny nasłuch jest lokalny. Stosuj wąską listę zaufanych adresów IPv4, nie publiczny dostęp. Bez jawnych CIDR dozwolony jest tylko loopback. Parser odrzuca /0 i nie realizuje pełnego IPv6; nie traktuj zapisów IPv6 w konfiguracji jako dowodu działania filtracji. Nie ustawiaj 0.0.0.0/0.
- CSP domyślnie blokuje osadzanie. SHADOW_PREVIEW_ORIGINS opcjonalnie dopuszcza wyłącznie jawnie podane, dokładne adresy HTTPS zaufanych ramek nadrzędnych; bez wildcard. Nie wyłącza kontroli adresu IP ani uwierzytelniania. Wdrożenie przez zewnętrzne proxy wymaga osobnego projektu zaufania, HTTPS i uwierzytelniania.
- Tokeny sesji przechowywane są w pamięci serwera. Dane aplikacji są plikiem JSON, nie szyfrowaną bazą danych; zabezpiecz uprawnienia plików i kopie.
- Nie uruchamiaj jako root. Nie publikuj sekretów ani danych runtime. Jeśli sekret trafił do historii Git, unieważnij go i wymień; usunięcie pliku z najnowszego commita nie usuwa historii.
- Nie traktuj flag connected/tunnelActive i wpisów lastVerifiedAt jako telemetrii VPN. Rzeczywistą konfigurację i kill switch systemu operacyjnego należy zweryfikować niezależnie.

## Kontrole

GitHub Actions: Bun Audit, OSV-Scanner, CodeQL, Gitleaks oraz testy i build. Dependabot przygotowuje aktualizacje; przeglądaj diff i wyniki CI przed scaleniem. Wyniki nie stanowią gwarancji braku wszystkich CVE ani bezpieczeństwa uruchomionego hosta.

Zobacz [instrukcję uruchomienia](README.md) i [architekturę](docs/Linux_Shadow_Architecture.md).

Konsola ROOT wymaga sesji, ponownego podania tokena operatora i jawnego potwierdzenia. Wykonawca jest opcjonalny, instalowany poza repozytorium i musi izolować VM od hosta aplikacji, sekretów i nieautoryzowanych sieci. Nie uruchamiaj serwera WWW jako root. Nie ma fallbacku do lokalnej powłoki. Raport nie dowodzi niezależnie skutków ani tożsamości VM.

Odczyt VPN wykorzystuje wyłącznie stałe polecenie diagnostyczne przez zaufanego wykonawcę VM. Nie odczytuje prywatnych kluczy WireGuard, nie zmienia tras ani zapory i nie używa lokalnego hosta jako zastępstwa.

Logowanie oraz ponowne uwierzytelnienie ROOT mają oddzielne limity: 8 błędnych prób z jednego adresu źródłowego na 60 sekund, następnie HTTP 429 z Retry-After. Budżet źródeł jest ograniczony do 1024 wpisów na limiter. Maksymalnie 128 aktywnych sesji operatora w procesie; wygasłe sesje są usuwane przy logowaniu. Limity są lokalne dla procesu i nie przetrwają restartu; klienci współdzielący adres proxy współdzielą także limit. Brak timerów i dodatkowych usług. Nie zastępuje to ochrony sieciowej.

Dodatkowe zabezpieczenia: odrębne poświadczenie ROOT (minimum 32 znaki, różne od tokena operatora), wymagany SHA-256 zaufanego launchera, wspólny limit jednego aktywnego wywołania wykonawcy (ROOT lub odczyt VPN), atomowy zapis stanu z uprawnieniami 0600 i katalogiem 0700, odrzucanie dowiązań oraz nieprawidłowych obiektów JSON. Zdarzenia logowania, zapisu polityki i wykonania ROOT są logowane w formacie JSON bez polecenia, wyniku i sekretów. Logi procesu należy przesyłać do chronionego, zewnętrznego magazynu; same logi aplikacji nie są odporne na manipulację przez administratora hosta. Limity nagłówków i czasu żądania ograniczają część ataków HTTP. Nie jest to ochrona przed pełnoskalowym DDoS ani firewall VM.

Sesje: tokeny są przechowywane wyłącznie jako SHA-256 po stronie serwera; maksymalny czas życia to 60 minut, limit bezczynności 15 minut. Odrzucane są żądania przeglądarkowe do API oznaczone jako cross-site lub same-site. Klient nie wysyła tokenów do obcych origin ani nie podąża za przekierowaniami API. Nie jest to zastępstwo dla HTTPS. Wczytywanie konfiguracji odtwarza wyłącznie zwalidowane pola, bez zaufania do historycznej telemetrii.

## Łańcuch dostaw

CI przypina bezpośrednio używane GitHub Actions do pełnych SHA commitów i Bun do wersji 1.4.5. Przed instalacją skrypt verify:locks sprawdza zgodność manifestu, wersji i SHA-512 w obu lockfile, dopuszczając wyłącznie oficjalny rejestr npm. CI instaluje pakiety bez skryptów cyklu życia; testy kompilacji potwierdzają zgodność. Nie oznacza to niezależnego audytu kodu wszystkich pakietów ani blokady zmian w samym repozytorium. Aktualizacje pinów i obu lockfile muszą być przeglądane razem.

## Ograniczenia zasobów i publikacji

API ma lokalny budżet 180 żądań na adres i 1200 łącznie na minutę, maksymalnie 1024 źródła, do 32 jednocześnie obsługiwanych odpowiedzi oraz limit 256 połączeń TCP na proces. Odrzucane są skompresowane ciała JSON i nieznane pola żądania ROOT. Limit może objąć wszystkich klientów za wspólnym proxy; restart resetuje budżety. Nie zastępuje ochrony DDoS przed proxy/firewallem. Serwer publikuje wyłącznie migawkę index.html oraz zwykłych plików JS/CSS w dist/assets (maks. 256 plików, 32 MiB łącznie, 16 MiB na plik). Nie publikuje dowiązań, map źródeł, innych plików, ani plików dodanych po starcie. Zmiana builda wymaga kontrolowanego restartu. Migawka nie stanowi kryptograficznego dowodu pochodzenia builda.
