# Linux_Shadow_SI_VM — konsola ROOT

Cel wyłączny: Mitek_1/Linux_Shadow_SI_VM. Nie korzysta z AI Linux ani z MCP. Serwer WWW pozostaje nieuprzywilejowany.

## Konfiguracja

Domyślnie brak wykonawcy: raport rejected, nic nie zostaje uruchomione. Administrator musi zainstalować i zweryfikować dedykowany launcher poza repozytorium, z właścicielem root, bez prawa zapisu dla grupy i innych użytkowników. Ustaw SHADOW_ROOT_EXECUTOR na jego bezwzględną ścieżkę. Nie ustawiaj ścieżki do bash, sudo ani ogólnej powłoki. Launcher musi ograniczać wykonanie do wyznaczonej izolowanej VM, bez montowania hosta, sekretów lub dostępu do nieautoryzowanych sieci, i egzekwować własną politykę poleceń, limit czasu i zakończenie procesów potomnych. Nie udostępniaj publicznie panelu.

## Kontrakt wykonawcy

Jedna linia JSON przez stdin: version, id, target, command, timeoutMs (25000). Odpowiedź JSON przez stdout: id, target, effectiveUid, exitCode, stdout, stderr, opcjonalne observations (rzeczywiście zaobserwowane zmiany). Raportuje tożsamość rzeczywistego wykonawcy; nie generuj fikcyjnego UID ani skutków. Nie używaj lokalnego hosta jako fallbacku. Kod aplikacji nie dostarcza samego launchera ani nie potwierdza połączenia z Mitek_1.

Operator loguje się, wpisuje polecenie, ponownie podaje SVL Token Operator i potwierdza. Jedno polecenie naraz. Raport obejmuje czas, kod wyjścia, UID zgłoszone przez runner, stdout/stderr, etapy i zgłoszone obserwacje. Nieznany wynik nie jest sukcesem; brak automatycznego ponawiania. Raport w przeglądarce nie jest trwałym dziennikiem audytu; nie wpisuj sekretów w polecenia. Wykonawca powinien prowadzić własny chroniony audyt i filtrować wrażliwe dane.
