# Linux_Shadow_SI_VM — konsola ROOT

Cel wyłączny: Mitek_1/Linux_Shadow_SI_VM. Nie korzysta z AI Linux ani z MCP. Serwer WWW pozostaje nieuprzywilejowany.

## Konfiguracja

Domyślnie brak wykonawcy: raport rejected, nic nie zostaje uruchomione. Administrator musi zainstalować i zweryfikować dedykowany launcher poza repozytorium, z właścicielem root, bez prawa zapisu dla grupy i innych użytkowników. Ustaw SHADOW_ROOT_EXECUTOR na jego bezwzględną ścieżkę oraz SHADOW_ROOT_EXECUTOR_SHA256 na SHA-256 uprzednio sprawdzonego pliku (np. sha256sum w prywatnym terminalu). Przy każdej aktualizacji launchera sprawdź jego pochodzenie i jawnie zaktualizuj pin. Ustaw oddzielny SHADOW_ROOT_OPERATOR_TOKEN, różny od SVL_TOKEN_OPERATOR, o długości co najmniej 32 znaków. Wygeneruj go prywatnie, np. npm run token:operator -- --generate, i umieść w Secrets, nigdy w Git. Bez pinu nie uruchamia się launcher; bez osobnego tokena nie wykonuje się ROOT. Nie ustawiaj ścieżki do bash, sudo ani ogólnej powłoki. Launcher musi ograniczać wykonanie do wyznaczonej izolowanej VM, bez montowania hosta, sekretów lub dostępu do nieautoryzowanych sieci, i egzekwować własną politykę poleceń, limit czasu i zakończenie procesów potomnych. Nie udostępniaj publicznie panelu.

## Kontrakt wykonawcy

Jedna linia JSON przez stdin: version, id, target, command, timeoutMs (25000). Odpowiedź JSON przez stdout: id, target, effectiveUid, exitCode, stdout, stderr, opcjonalne observations (rzeczywiście zaobserwowane zmiany). Raportuje tożsamość rzeczywistego wykonawcy; nie generuj fikcyjnego UID ani skutków. Nie używaj lokalnego hosta jako fallbacku. Kod aplikacji nie dostarcza samego launchera ani nie potwierdza połączenia z Mitek_1.

Operator loguje się, wpisuje polecenie, podaje oddzielny token ROOT i potwierdza. Jedno polecenie naraz. Raport obejmuje czas, kod wyjścia, UID zgłoszone przez runner, stdout/stderr, etapy i zgłoszone obserwacje. Nieznany wynik nie jest sukcesem; brak automatycznego ponawiania. Raport w przeglądarce nie jest trwałym dziennikiem audytu; nie wpisuj sekretów w polecenia. Wykonawca powinien prowadzić własny chroniony audyt i filtrować wrażliwe dane.

Zdarzenia ROOT są logowane jako metadane żądania i raportu bez treści polecenia ani stdout/stderr. Odczyt WireGuard współdzieli blokadę wykonawcy. Niezależny audyt hosta, izolacja oraz weryfikacja rzeczywistej tożsamości VM pozostają obowiązkami administratora.
