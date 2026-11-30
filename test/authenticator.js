// 테스트용 소프트웨어 인증기. P-256 키를 만들고 WebAuthn 응답을 서명한다. (attestation: none)
import { createHash, generateKeyPairSync, randomBytes, sign } from 'node:crypto';

const sha256 = (data) => createHash('sha256').update(data).digest();
const b64 = (data) => Buffer.from(data).toString('base64url');

// 필요한 형식만 지원하는 작은 CBOR 인코더
function head(major, n) {
  if (n < 24) return Buffer.from([(major << 5) | n]);
  if (n < 256) return Buffer.from([(major << 5) | 24, n]);
  return Buffer.from([(major << 5) | 25, n >> 8, n & 255]);
}
function cbor(value) {
  if (typeof value === 'number') return value >= 0 ? head(0, value) : head(1, -1 - value);
  if (typeof value === 'string') return Buffer.concat([head(3, Buffer.byteLength(value)), Buffer.from(value)]);
  if (Buffer.isBuffer(value)) return Buffer.concat([head(2, value.length), value]);
  return Buffer.concat([head(5, value.size), ...[...value].flatMap(([k, v]) => [cbor(k), cbor(v)])]);
}

const FLAG_UP = 0x01;
const FLAG_UV = 0x04;
const FLAG_AT = 0x40;

export function createAuthenticator({ origin, rpID }) {
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const id = randomBytes(32);
  let userHandle;

  const clientData = (type, challenge, from = origin) =>
    Buffer.from(JSON.stringify({ type, challenge, origin: from, crossOrigin: false }));
  const authData = (flags, ...extra) =>
    Buffer.concat([sha256(rpID), Buffer.from([flags]), Buffer.alloc(4), ...extra]);

  return {
    id: b64(id),
    register(options, overrides = {}) {
      userHandle = options.user.id;
      const jwk = publicKey.export({ format: 'jwk' });
      const cose = cbor(new Map([
        [1, 2], [3, -7], [-1, 1],
        [-2, Buffer.from(jwk.x, 'base64url')], [-3, Buffer.from(jwk.y, 'base64url')],
      ]));
      const attested = [Buffer.alloc(16), Buffer.from([0, id.length]), id, cose];
      const attestationObject = cbor(new Map([
        ['fmt', 'none'], ['attStmt', new Map()],
        ['authData', authData(FLAG_UP | FLAG_UV | FLAG_AT, ...attested)],
      ]));
      return {
        id: b64(id), rawId: b64(id), type: 'public-key', clientExtensionResults: {},
        response: {
          clientDataJSON: b64(clientData('webauthn.create', options.challenge, overrides.origin)),
          attestationObject: b64(attestationObject),
          transports: ['internal'],
        },
      };
    },
    login(options, overrides = {}) {
      const data = authData(overrides.flags ?? FLAG_UP | FLAG_UV);
      const client = clientData('webauthn.get', options.challenge, overrides.origin);
      const signature = sign('sha256', Buffer.concat([data, sha256(client)]), privateKey);
      return {
        id: b64(id), rawId: b64(id), type: 'public-key', clientExtensionResults: {},
        response: {
          clientDataJSON: b64(client), authenticatorData: b64(data),
          signature: b64(signature), userHandle,
        },
      };
    },
  };
}
