# data-proxy

data intercept framework

## Generate the CA

The proxy signs a leaf certificate per domain with a local Certificate
Authority. The CA files must live in `storage/ca/` as `data-proxy.crt` and
`data-proxy.key` (this is where `CertManager` reads them from).

```bash
# private key (no password)
openssl genrsa -out storage/ca/data-proxy.key 2048

# self-signed CA cert with v3 extensions
# keep it at 397 days or fewer — iOS/macOS reject longer-lived certs
openssl req -x509 -new -nodes \
    -key storage/ca/data-proxy.key \
    -sha256 -days 365 \
    -reqexts v3_req -extensions v3_ca \
    -out storage/ca/data-proxy.crt \
    -subj "/C=BR/ST=SP/L=Octrys/O=data-proxy/CN=data-proxy"
```

Regenerating the CA invalidates every previously issued leaf cert, so it must
be re-installed on every client device afterwards.

## Install the CA on clients

Install `storage/ca/data-proxy.crt` as a trusted root on the client device.
Clients can download it over HTTP from the proxy host on port `3000` (the HTTP
proxy serves `storage/ca/` there).

## Allow Node to bind ports 80 and 443

The proxies listen on ports 80 and 443. On Linux, only root can bind ports
below 1024, so grant the `node` binary that one capability instead of running
the proxy with `sudo`:

```bash
sudo setcap cap_net_bind_service=+ep "$(readlink -f "$(which node)")"
```

`readlink -f` resolves symlinks (nvm, `/usr/bin/node` alternatives), because
`setcap` must target the real binary. Check it with:

```bash
getcap "$(readlink -f "$(which node)")"
# .../node cap_net_bind_service=ep
```

The capability is stored on that specific binary file, so:

- it applies to every script run with that `node`, not only this project
- it is lost when Node is upgraded or reinstalled (each nvm version is a
  separate binary), so run the command again afterwards

To revoke it:

```bash
sudo setcap -r "$(readlink -f "$(which node)")"
```

## Services

Each service is a handler over the shared proxy. Run one with its npm script
(`<name>:dev` to watch, `<name>:run` for the built `dist/`).

| Service | Purpose |
|---|---|
| `rom` | ROM: Golden Age — observe and log. |
| `oldverso` | Strip HTML comments/meta and retitle pages on `oldverso.com`. |
| `mir4` | MIR4 — redirect the client's login to our own servers. |

### mir4

Intercepts the MIR4 client's login HTTP (DNS already points `*.mir4global.com`
at the proxy) and sends it to our servers instead of Wemade's:

- `env.json` is rewritten so every version uses the `version/check` that the proxy
  intercepts; beta and stage versions point at another domain. Its predecessor
  `serverinfo.json`, which builds before 193 read, is left alone.
- `version/check` is rewritten so the client's `FrontServerList` becomes
  `mir4-server`'s `front-map.json` (region -> our front proxy, `frontMapFile` in
  `config/mir4.json`) and guest login is allowed with no pending patch.
- `/auth/*` is answered by `mir4-api`'s auth service (`authBase`, `http` or
  `https`), so the client gets a session we issued. Set `authBase` to `""` to leave auth alone and let the
  client get a **real** token — needed when relaying to the real front server
  (`mir4-server`'s front proxy), which only accepts real tokens.
- `launcher/getGameVersion` can report another client build, so the launcher
  installs that one: set `releaseGameVersion` to its number (e.g. `196`). `null`
  keeps the real one. It changes only the client: `version/check` still gives the
  patch of whatever game version that client asks for.
- `versionCheckFile` and `serverInfoFile` are JSON files to answer with, as they
  are, instead of the rewrites above: the first to `version/check`, the second to
  `serverinfo.json` and `env.json` (its replacement since build 193). The front
  map is not applied to them, so put our front in `FrontServerList` yourself. They
  are read on every request, so edits need no restart; if one is missing or not
  JSON, the error is logged and the client gets the real answer. `null` turns each
  off. [`config/samples/`](config/samples/) has one of each, for game version
  1.134.1 (client build 192): copy them and change
  - `FrontServerURL` and `FrontServerList` to the addresses in your front map
    (`FrontServerList` is JSON inside a string);
  - `PatchSubPath`, in both files, to the patch of your version. `version/check`
    leaves it empty for old versions, but the real `serverinfo.json` still lists
    them, as `live/<version>/`;
  - the version, which is the key in `BaseSetting` and `WemadeServiceVersion`.

```bash
npm run mir4:dev   # reads config/mir4.json
```

`frontMapFile` points at the `front-map.json` that `mir4-server`'s front proxy
writes; it already holds the client-reachable address of each region's listener,
so nothing is configured here twice. Start the front proxy first so the map
exists. The protocol is documented in `mir4-tools/docs/protocol.md`. Note: the
proxy still forwards each intercepted request to the real upstream before our
rewrite runs, so a test sends the client's own login request to Wemade once; use
only your own account.
