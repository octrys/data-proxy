import fs from "fs";
import os from "os";
import path from "path";
import forge from "node-forge";

export const makeTempDir = (prefix: string): string =>
    fs.mkdtempSync(path.join(os.tmpdir(), `data-proxy-${prefix}-`));

// Writes a throwaway self-signed CA as <caName>.crt / <caName>.key into caDir.
export const writeTestCa = (caDir: string, caName = "data-proxy"): forge.pki.Certificate => {
    const keys = forge.pki.rsa.generateKeyPair(2048);
    const cert = forge.pki.createCertificate();
    cert.publicKey = keys.publicKey;
    cert.serialNumber = "01";
    cert.validity.notBefore = new Date();
    cert.validity.notAfter = new Date(Date.now() + 24 * 60 * 60 * 1000);
    const subject = [{ name: "commonName", value: "test-ca" }];
    cert.setSubject(subject);
    cert.setIssuer(subject);
    cert.setExtensions([{ name: "basicConstraints", cA: true }]);
    cert.sign(keys.privateKey, forge.md.sha256.create());
    fs.writeFileSync(path.join(caDir, `${caName}.crt`), forge.pki.certificateToPem(cert));
    fs.writeFileSync(path.join(caDir, `${caName}.key`), forge.pki.privateKeyToPem(keys.privateKey));
    return cert;
};
