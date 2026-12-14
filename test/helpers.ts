import dgram from "dgram";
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

// Minimal UDP DNS server answering every A query with the given IPv4 address
// and every other query with an empty answer. Lets tests prove a lookup went
// through the configured servers rather than the OS resolver.
export const startFakeDnsServer = async (port: number, answers: Record<string, string>): Promise<dgram.Socket> => {
    const socket = dgram.createSocket("udp4");
    socket.on("message", (query, remote) => {
        const { name, questionEnd } = readQuestionName(query);
        const queryType = query.readUInt16BE(questionEnd);
        const address = queryType === 1 ? answers[name] : undefined;
        const header = Buffer.alloc(12);
        query.copy(header, 0, 0, 2); // id
        header.writeUInt16BE(address ? 0x8180 : 0x8183, 2); // response, NOERROR or NXDOMAIN
        header.writeUInt16BE(1, 4); // one question
        header.writeUInt16BE(address ? 1 : 0, 6); // answers
        const question = query.subarray(12, questionEnd + 4);
        const answer = address ? encodeARecord(address) : Buffer.alloc(0);
        socket.send(Buffer.concat([header, question, answer]), remote.port, remote.address);
    });
    await new Promise<void>((resolve) => socket.bind(port, "127.0.0.1", resolve));
    return socket;
};

const readQuestionName = (query: Buffer): { name: string; questionEnd: number } => {
    const labels: string[] = [];
    let offset = 12;
    while (query[offset] !== 0) {
        const length = query[offset];
        labels.push(query.subarray(offset + 1, offset + 1 + length).toString());
        offset += length + 1;
    }
    return { name: labels.join(".").toLowerCase(), questionEnd: offset + 1 };
};

const encodeARecord = (address: string): Buffer => {
    const record = Buffer.alloc(16);
    record.writeUInt16BE(0xc00c, 0); // pointer to the question name
    record.writeUInt16BE(1, 2); // type A
    record.writeUInt16BE(1, 4); // class IN
    record.writeUInt32BE(60, 6); // ttl
    record.writeUInt16BE(4, 10); // rdlength
    address.split(".").forEach((octet, index) => record.writeUInt8(Number(octet), 12 + index));
    return record;
};
