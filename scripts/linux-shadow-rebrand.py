#!/usr/bin/env python3
"""One-shot filename migration for tracked Linux Shadow project files.

Keep tool-discovered filenames and existing Codex stdio entrypoint stable.
Do not touch repository IDs, API endpoints, model IDs or exported symbols.
Run from a clean Git checkout; inspect the staged diff and run CI before merge.
"""
from pathlib import Path, PurePosixPath
import os
import re
import subprocess

ROOT = Path(__file__).resolve().parents[1]
os.chdir(ROOT)

def git(*args):
    return subprocess.check_output(["git", *args])

if git("status", "--porcelain"):
    raise SystemExit("Rebranding requires a clean checkout.")

paths = [os.fsdecode(p) for p in git("ls-files", "-z").split(b"\0") if p]
reserved = {
    ".env.example", ".gitignore", ".github/dependabot.yml",
    "README.md", "SECURITY.md", "package.json", "bun.lock",
    "index.html", "metadata.json", "tsconfig.json", "vite.config.ts",
    "scripts/mcp-stdio.mjs",  # Existing Codex registrations use this exact path.
}
def target(p):
    old = PurePosixPath(p)
    if p in reserved or p.startswith(".github/workflows/"):
        return p
    if re.match(r"linux[-_]shadow[-_]", old.name, re.I):
        return p
    return str(old.with_name("linux-shadow-" + old.name))

mapping = {p: target(p) for p in paths if target(p) != p}
if len({mapping.get(p, p) for p in paths}) != len(paths):
    raise SystemExit("Filename collision")
for old, new in mapping.items():
    if Path(new).exists() or Path(old).is_symlink():
        raise SystemExit(f"Unsafe destination or symlink: {old}")

names = {}
for old, new in mapping.items():
    a, b = PurePosixPath(old).name, PurePosixPath(new).name
    if a in names and names[a] != b:
        raise SystemExit(f"Ambiguous basename: {a}")
    names[a] = b

if not mapping:
    print("All eligible filenames are already branded.")
    raise SystemExit(0)

def alternatives(items):
    return "|".join(re.escape(x) for x in sorted(items, key=len, reverse=True))

full = re.compile(r"(?<![\w.$-])(" + alternatives(names) + r")(?![\w.-])")
escaped = {a.replace(".", r"\."): b.replace(".", r"\.") for a, b in names.items()}
escaped_re = re.compile(r"(?<![\w.$-])(" + alternatives(escaped) + r")(?![\w.-])")
stems = {}
for old, new in names.items():
    if re.search(r"\.(?:tsx?|mjs|jsx?)$", old) and not old.endswith(".d.ts"):
        stems[re.sub(r"\.(?:tsx?|mjs|jsx?)$", "", old)] = re.sub(r"\.(?:tsx?|mjs|jsx?)$", "", new)
stem_re = re.compile(r"(['\"\x60](?:\.{1,2}/|@/)(?:[^/'\"\x60\n]+/)*)(" + alternatives(stems) + r")(?=(?:\.js|\.jsx)?['\"\x60])")
text_ext = {".ts", ".tsx", ".js", ".jsx", ".mjs", ".json", ".md", ".html",
            ".css", ".cpp", ".conf", ".yml", ".yaml", ".lock", ".txt", ".svg", ".sh", ".py"}

# Transform references in the original locations before moving any source.
changed = 0
for old in paths:
    if old == "scripts/linux-shadow-rebrand.py" or old.startswith(".github/workflows/"):
        continue
    path = Path(old)
    if path.suffix not in text_ext and old not in {".env.example", ".gitignore"}:
        continue
    data = path.read_bytes()
    try:
        before = data.decode("utf-8")
    except UnicodeDecodeError:
        continue
    after = full.sub(lambda m: names[m[0]], before)
    after = stem_re.sub(lambda m: m[1] + stems[m[2]], after)
    after = escaped_re.sub(lambda m: escaped[m[0]], after)
    if old in {"package.json", "bun.lock"}:
        after = after.replace('"shadow-si-v2"', '"linux-shadow-si-vm"')
    if old == "index.html":
        after = after.replace("AEON-OMEGA OS v1.0.0", "Linux Shadow OS v1.0.0")
    if old == "README.md":
        after = re.sub(r"\A# [^\n]*", "# Linux Shadow SI VM — klient transmisji na żywo", after)
    if old == "src/core/mitek1AbarkusSystem.test.ts":
        # The assertion still checks the exact required screenshot family after renaming.
        after = after.replace("/assets/aistudio/Screenshot_20261211_14",
                              "/assets/aistudio/linux-shadow-Screenshot_20261211_14")
    if old == "src/core/nikolaChat.ts":
        # A branded source filename is not an explicit mention of the Shadow agent.
        anchor = "  const mentionsAegis ="
        start = after.index(anchor)
        end = after.index("  const nikolaPurged =", start)
        route_checks = after[start:end].replace("effectiveText", "agentRoutingText")
        after = (after[:start] +
                 "  const agentRoutingText = effectiveText.replace(/\\blinux-shadow-[\\w.-]+\\.(?:tsx?|jsx?|mjs|json|css|html|md|cpp|conf|png|jpe?g)\\b/gi, '');\n" +
                 route_checks + after[end:])
    if old in {"src/core/subagentToolGating.ts", "src/core/nikolaProjectSubagent.ts"}:
        # Keep both the legacy launch entrypoint and the branded implementation readable.
        after = after.replace(r"linux-shadow-server\.ts", r"(?:linux-shadow-)?server\.ts")
    if old == "src/core/githubRaidMirrorServer.ts" and "server.ts" in mapping:
        # Keep the compatibility entrypoint in the existing sync allowlist.
        after = after.replace("  'linux-shadow-server.ts',", "  'server.ts',\n  'linux-shadow-server.ts',", 1)
    if after != before:
        path.write_bytes(after.encode("utf-8"))
        changed += 1

for old, new in sorted(mapping.items()):
    subprocess.run(["git", "mv", "--", old, new], check=True)

# Preserve old host launch commands while the implementation is branded.
if "server.ts" in mapping:
    Path("server.ts").write_text(
        "// Compatibility entrypoint for existing Linux Shadow deployments.\n"
        "import './linux-shadow-server.ts';\n", encoding="utf-8"
    )

report = Path("docs/linux-shadow-file-naming.md")
report.parent.mkdir(parents=True, exist_ok=True)
report.write_text(
    "# Linux Shadow — migracja nazw plików\n\n"
    "Nazwy własnych plików mają prefiks linux-shadow-. Zachowano nazwy wymagane "
    "przez narzędzia, konfigurację GitHub Actions oraz dotychczasową ścieżkę MCP stdio. "
    "server.ts pozostaje zgodnościowym punktem wejścia. Identyfikatory repozytorium i API bez zmian.\n\n"
    "## Mapa migracji\n\n"
    + "\n".join(f"- {old} → {new}" for old, new in sorted(mapping.items()))
    + "\n", encoding="utf-8"
)
subprocess.run(["git", "add", "-A"], check=True)
print(f"Renamed {len(mapping)} files; updated references in {changed} text files.")
