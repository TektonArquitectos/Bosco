/* Apple Wallet sin Mac: prepara los certificados del Club Bosco desde Windows (o cualquier compu con Node).

   Paso 1 — crear la llave y la solicitud de certificado (CSR):
       node dev/apple-wallet-setup.mjs csr
     → deja en la carpeta apple-wallet-secretos/ (fuera de git):  pass.key  y  pass.csr
     Sube pass.csr en developer.apple.com → Certificates → (+) → «Pass Type ID Certificate».

   Paso 2 — convertir lo que bajaste de Apple en las variables de Vercel:
       node dev/apple-wallet-setup.mjs env  ruta\pass.cer  ruta\AppleWWDRCAG4.cer
     → revisa que el certificado sea de esa llave, saca el Pass Type ID y el Team ID, y escribe
       apple-wallet-secretos/vercel-env.txt con las 5 variables listas para pegar en Vercel.

   Paso 3 (opcional) — probar que el pase se firma bien, sin subir nada:
       node dev/apple-wallet-setup.mjs test
     → crea apple-wallet-secretos/prueba.pkpass. Mándatelo por correo y ábrelo en un iPhone.

   La llave privada NUNCA sale de tu computadora salvo para pegarla en Vercel. No la subas a GitHub
   (la carpeta apple-wallet-secretos/ ya está en .gitignore). */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import forge from 'node-forge';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'apple-wallet-secretos');
fs.mkdirSync(OUT, { recursive: true });
const [cmd, a1, a2] = process.argv.slice(2);

function readCert(file) {
  const buf = fs.readFileSync(file);
  const txt = buf.toString('utf8');
  if (txt.includes('-----BEGIN CERTIFICATE-----')) return forge.pki.certificateFromPem(txt);
  return forge.pki.certificateFromAsn1(forge.asn1.fromDer(forge.util.createBuffer(buf.toString('binary'))));   /* .cer de Apple = DER */
}
/* el Pass Type ID viene en el campo UID (OID 0.9.2342.19200300.100.1.1), que forge no nombra */
const OID = { UID: '0.9.2342.19200300.100.1.1' };
const attr = (cert, short) => { const f = cert.subject.attributes.find(x => x.shortName === short || x.name === short || (OID[short] && x.type === OID[short])); return f ? f.value : ''; };

if (cmd === 'csr') {
  const keyFile = path.join(OUT, 'pass.key');
  if (fs.existsSync(keyFile)) { console.log('Ya existe ' + keyFile + '. Si de verdad quieres otra, bórrala primero.'); process.exit(1); }
  console.log('Generando llave RSA de 2048 bits…');
  const keys = forge.pki.rsa.generateKeyPair(2048);
  const csr = forge.pki.createCertificationRequest();
  csr.publicKey = keys.publicKey;
  csr.setSubject([{ name: 'commonName', value: 'Bosco Coffee House Club' }, { name: 'countryName', value: 'MX' }]);
  csr.sign(keys.privateKey, forge.md.sha256.create());
  fs.writeFileSync(keyFile, forge.pki.privateKeyToPem(keys.privateKey), { mode: 0o600 });
  fs.writeFileSync(path.join(OUT, 'pass.csr'), forge.pki.certificationRequestToPem(csr));
  console.log('Listo:\n  ' + path.join(OUT, 'pass.csr') + '  ← súbelo a Apple\n  ' + keyFile + '  ← tu llave privada (no la compartas)');
} else if (cmd === 'env') {
  if (!a1 || !a2) { console.log('Uso: node dev/apple-wallet-setup.mjs env ruta\\pass.cer ruta\\AppleWWDRCAG4.cer'); process.exit(1); }
  const key = forge.pki.privateKeyFromPem(fs.readFileSync(path.join(OUT, 'pass.key'), 'utf8'));
  const cert = readCert(a1), wwdr = readCert(a2);
  const pub = cert.publicKey;
  if (pub.n.compareTo(key.n) !== 0) { console.log('✗ Ese certificado NO es de la llave pass.key. ¿Subiste el pass.csr de esta carpeta?'); process.exit(1); }
  const type = attr(cert, 'UID'), team = attr(cert, 'OU');
  if (!/^pass\./.test(type)) console.log('⚠ El certificado no parece de un Pass Type ID (UID=' + type + ').');
  if (!/G4/.test(attr(wwdr, 'OU') + ' ' + attr(wwdr, 'CN'))) console.log('⚠ El certificado intermedio no parece el WWDR G4 (' + attr(wwdr, 'CN') + ' / ' + attr(wwdr, 'OU') + ').');
  const b64 = s => Buffer.from(s, 'utf8').toString('base64');
  const lines = [
    'APPLE_PASS_TYPE_ID=' + type,
    'APPLE_TEAM_ID=' + team,
    'APPLE_PASS_CERT=' + b64(forge.pki.certificateToPem(cert)),
    'APPLE_PASS_KEY=' + b64(forge.pki.privateKeyToPem(key)),
    'APPLE_WWDR_CERT=' + b64(forge.pki.certificateToPem(wwdr))
  ];
  fs.writeFileSync(path.join(OUT, 'vercel-env.txt'), lines.join('\n') + '\n', { mode: 0o600 });
  console.log('✓ El certificado es de tu llave. Pass Type ID: ' + type + ' · Team ID: ' + team + ' · vence: ' + cert.validity.notAfter.toISOString().slice(0, 10));
  console.log('✓ Escribí ' + path.join(OUT, 'vercel-env.txt') + ' con las 5 variables (una por renglón, NOMBRE=valor).');
  console.log('  En Vercel → Settings → Environment Variables → pega cada una (Production y Preview) y haz Redeploy.');
} else if (cmd === 'test') {
  const env = Object.fromEntries(fs.readFileSync(path.join(OUT, 'vercel-env.txt'), 'utf8').trim().split('\n').map(l => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]));
  Object.assign(process.env, env);
  const { buildPkpass, appleReady } = await import('../api/_wallet.js');
  if (!appleReady) { console.log('✗ Faltan variables en vercel-env.txt'); process.exit(1); }
  const { DEFAULT_CONFIG } = await import('../api/_club.js');
  const m = { code: 'PRUEBA', name: 'Cliente de prueba', pet: 'Bosco', points: 4, totalStamps: 4, totalRedeemed: 0, history: [], updatedAt: Date.now() };
  const buf = await buildPkpass(m, DEFAULT_CONFIG, process.env.PUBLIC_URL || 'https://bosco-menu.vercel.app');
  fs.writeFileSync(path.join(OUT, 'prueba.pkpass'), buf);
  console.log('✓ Pase firmado: ' + path.join(OUT, 'prueba.pkpass') + ' (' + buf.length + ' bytes). Ábrelo en un iPhone para verlo.');
} else {
  console.log('Comandos: csr | env <pass.cer> <AppleWWDRCAG4.cer> | test   (lee el comentario al inicio de este archivo)');
}
