# Linux Shadow SI · Double VPN

Lokalny panel do podglądu i edycji polityki Double VPN. Moduł czatu, panele agentów i integracje zewnętrzne zostały usunięte z interfejsu. Serwer odrzuca pozostałe endpointy API i połączenia WebSocket.

## Uruchomienie

Skonfiguruj `SHADOW_ADMIN_TOKEN` oraz, jeśli sieć tego wymaga, `SHADOW_INTERNAL_CIDRS` na podstawie [.env.example](./.env.example). Uruchom:

```bash
npm install
npm run dev
```

Serwer dopuszcza połączenia wyłącznie z loopback i wskazanych prywatnych podsieci. Do panelu wymagany jest token administratora.

> Panel zapisuje politykę tunelu w stanie aplikacji. Nie konfiguruje samodzielnie interfejsów VPN systemu operacyjnego ani nie weryfikuje routingu hosta.

## Weryfikacja

```bash
npm run lint
npm test
npm run build
```


## Nazewnictwo plików

Pliki własne projektu używają prefiksu `linux-shadow-`. Standardowe nazwy konfiguracji narzędzi, lockfile oraz zgodnościowy punkt wejścia `server.ts` pozostają bez zmian.
