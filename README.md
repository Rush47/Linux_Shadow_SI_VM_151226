# orbital_station — Klient Transmisji na Żywo (`Linux_Shadow_SI_VM`)

Klient transmisji na żywo z serwerem WebSocket (`/ws/live-transmission`) i wsparciem mostka noVNC / RFB dla maszyny wirtualnej `Linux_Shadow_SI_VM` w węźle `orbital_station`.

## Funkcje
- **Transmisja na żywo (WebSocket + noVNC/RFB)**: interaktywny podgląd pulpitu `Linux_Shadow_SI_VM`, przekazywanie myszy i klawiatury, profile jakości (`720p30`, `1080p30`, `1080p60`, `1440p30`), kontrola zasilania VM oraz wykres telemetrii w czasie rzeczywistym.
- **Konsola VM**: zsynchronizowana konsola szeregowa/SSH `root@Linux_Shadow_SI_VM` działająca przez WebSocket.
- **Połączenie i obecność operatorów**: konfiguracja węzła docelowego, trybu transportu (`ws-native` lub zewnętrzny `ws://`/`wss://` noVNC/RFB) oraz lista aktywnych operatorów.
- **Zrzuty ekranu i dziennik zdarzeń**: zapisywanie klatek PNG z transmisji na żywo oraz filtrowalny dziennik synchronizacji i zdarzeń.

## Uruchomienie
```bash
npm install
npm run dev
```

Serwer nasłuchuje wyłącznie na `127.0.0.1`; API i WebSocket nie są dostępne z innych urządzeń. WebSocket odrzuca połączenia z obcych źródeł.

## Testy i budowanie
```bash
npm test
npm run lint
npm run build
```

## Bezpieczeństwo dostępu zdalnego

Przed udostępnieniem aplikacji ustaw silny, losowy `SHADOW_ADMIN_TOKEN` w Secrets środowiska (nie w repozytorium). Zdalne API, sesja operatora oraz WebSocket wymagają uwierzytelnienia. W przeglądarce użyj formularza logowania. Dostęp bez tokena jest ograniczony do bezpośredniego, nieproxy'owanego localhost. Nie umieszczaj tokenów, historii rozmów ani prywatnych danych w publicznym GitHub. Plik `data/shadow-si-state.json` pozostaje lokalny w synchronizacji zdalnej. Przy konflikcie Git zachowuje kopie i przerywa push; nie używa force. Audyt znanych podatności: `bun audit`. Instalacja: `bun install --frozen-lockfile`.

## Security deployment requirements

- Set a strong random `SHADOW_ADMIN_TOKEN` in the platform's secret store. The server defaults to loopback; set `HOST=0.0.0.0` only behind an authenticated HTTPS proxy. Set `SHADOW_ALLOWED_ORIGINS`, `SHADOW_FRAME_ANCESTORS`, and `ALLOWED_HOSTS` to exact preview origins/hosts, not domain suffixes. Enable `SHADOW_TRUST_PROXY=loopback` only for a trusted local reverse proxy that replaces forwarded headers.
- Root commands use an administrator-installed `SHADOW_ROOT_EXECUTOR` executable outside the project. Its protocol is `--cwd <path> -- /bin/bash -c <script>`. The runner must execute in a separate dedicated Linux VM/container, mapping only a reviewed workspace, with separate UID, PID/mount namespace, resource limits and no server secrets, host credentials or Docker socket. Unconfigured execution fails closed rather than running Bash on the web host. Root means root inside the dedicated VM, not the web host. The test script enables direct shell exclusively inside the Node test runner; never use test mode for deployment.
- Local runtime data, credentials and conflict files are excluded from Git synchronization. Review already-published manifests/screenshots, rotate any exposed credentials, and use a least-privilege GitHub token. The existing remote synchronization target is unchanged.
- GitHub Actions runs `bun audit` independently of the test suite. An absent runtime audit result means unknown, not zero. Run `bun audit` after dependency changes and audit actual OS packages separately on the VM.

## Exclusive live GitHub synchronization

The only remote is `Rush47/Linux_Shadow_SI_VM_151226@main`. The owner, repository, branch and bidirectional mode are fixed in the backend; old persisted state and environment overrides cannot redirect synchronization. Store a fine-grained PAT in the runtime secret `GITHUB_TOKEN` with access only to this repository, Contents read/write and Metadata read. If syncing workflow files, grant Workflows write only if necessary. No remote operation is attempted without a token or during Air-Gap. Remote HEAD and tracked local files are checked every 15 seconds, with existing debounced immediate sync and optional HMAC-signed push webhook for this exact repository/ref. No force-push, repo creation or alternate branch fallback. Runtime data and secrets remain excluded. During initial binding divergent local files are backed up before the remote version is applied. A running server is required; source changes may need a rebuild/restart, and binary/local-only files are not guaranteed to sync.
