# Linux_Shadow — pomiary Mitek_1

Archiwalny stan zawierał localhost, nie zweryfikowane zdalne połączenie. Nie jest podstawą do identyfikacji maszyny.

Skonfiguruj istniejącego zaufanego wykonawcę SHADOW_ROOT_EXECUTOR zgodnie z Linux_Shadow_ROOT.md. Musi działać na rzeczywistym, autoryzowanym Mitek_1/Linux_Shadow_SI_VM, a nie na hoście AI Studio. Ustaw SHADOW_MITEK_VPN_HOP1 i SHADOW_MITEK_VPN_HOP2 na dwie różne nazwy rzeczywistych interfejsów WireGuard. Na VM potrzebne są python3, iproute2 i wireguard-tools. Odczyt jest wywoływany przy logowaniu, ręcznym odświeżeniu i zapisaniu polityki. Nie ma demona ani automatycznych prób połączenia.

Odczytywane są flagi UP, endpoint i ostatni handshake (maks. 180 s uznawane za świeże). Pomiar wymaga zgodności zegara i odpowiedzi z identyfikatorem żądania, docelowym ID oraz UID 0 od zaufanego wykonawcy. Nie odczytujemy kluczy prywatnych. Dwa świeże handshake nie dowodzą łańcucha Double VPN, poprawnego routingu, firewalla ani opóźnienia. Te wartości pozostają niezweryfikowane. OpenVPN nie jest objęty tym odczytem. Konfiguracja w panelu nie zmienia sieci VM.

Brak odpowiedzi, błędna odpowiedź lub brak wykonawcy nie jest sukcesem. Nie ma fallbacku do localhost. Do faktycznego zestawiania tuneli potrzebne są prawdziwe endpointy, klucze i odrębna autoryzowana konfiguracja systemowa; aplikacja nie generuje ich ani nie zmienia zapory w ciemno.
