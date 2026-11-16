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
