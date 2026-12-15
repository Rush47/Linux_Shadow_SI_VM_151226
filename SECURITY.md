# Security policy

Report suspected vulnerabilities privately to the repository owner. Do not include live credentials or sensitive infrastructure details in public issues.

The server requires real administrator credentials. Origin validation is an additional browser control, not authentication. Deploy behind HTTPS with exact allowed origins; never publish an unrestricted root shell. The terminal must be routed through an administrator-provisioned isolated VM executor outside the checkout. The MCP stdio interface remains local.

Dependency scanning: `bun audit` and OSV-Scanner. Code scanning: CodeQL. Secret detection: Gitleaks. Dependabot proposes updates; review and test before merging. CI reports apply only to the scanned revision and tool scope, not the live Linux host.

If a secret appears in Git history, revoke and rotate it immediately. Deleting the latest file alone does not remove a leaked credential from history. Review public screenshots and manifests before sharing them. Do not commit runtime state, credentials or conversation histories.
