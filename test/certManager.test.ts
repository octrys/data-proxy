import fs from "fs";
import path from "path";
import { test } from "node:test";
import assert from "node:assert/strict";
import forge from "node-forge";
import { CertManager } from "../src/libraries/certManager";
import { makeTempDir, writeTestCa } from "./helpers";

test("rejects domains that are not hostnames", () => {
    const certDir = makeTempDir("certs");
    const certManager = new CertManager({ caDir: makeTempDir("ca"), certDir });
    for (const domain of ["", "../../evil", "a/b", "a..b", "-a.com", "a b.com", "a".repeat(64) + ".com"]) {
        assert.throws(() => certManager.generateCertificate(domain), /invalid domain/, domain);
    }
    assert.deepEqual(fs.readdirSync(certDir), []);
});

test("issues a leaf cert signed by the CA and reuses it", () => {
    const caDir = makeTempDir("ca");
    const certDir = makeTempDir("certs");
    const caCert = writeTestCa(caDir);
    const certManager = new CertManager({ caDir, certDir });

    const first = certManager.generateCertificate("api.example.com");
    assert.equal(first.certPath, path.join(certDir, "api.example.com.crt"));
    const leaf = forge.pki.certificateFromPem(fs.readFileSync(first.certPath, "utf8"));
    assert.ok(caCert.verify(leaf));
    assert.equal(leaf.subject.getField("CN").value, "api.example.com");
    const subjectAltName = leaf.getExtension("subjectAltName") as { altNames: { value: string }[] };
    assert.deepEqual(subjectAltName.altNames.map((name) => name.value), ["api.example.com"]);

    const pemBefore = fs.readFileSync(first.certPath, "utf8");
    certManager.generateCertificate("api.example.com");
    assert.equal(fs.readFileSync(first.certPath, "utf8"), pemBefore);
});

test("cleanCertificates removes leaf files only", () => {
    const certDir = makeTempDir("certs");
    fs.writeFileSync(path.join(certDir, "a.com.crt"), "");
    fs.writeFileSync(path.join(certDir, "a.com.key"), "");
    fs.writeFileSync(path.join(certDir, "notes.txt"), "");
    new CertManager({ certDir }).cleanCertificates();
    assert.deepEqual(fs.readdirSync(certDir), ["notes.txt"]);
});
