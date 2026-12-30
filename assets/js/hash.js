/* Password hashing: PBKDF2 with SHA-256.
   Browsers only offer crypto.subtle on https:// and localhost. On plain http://, such as
   http://192.168.1.5 while testing on a phone, the same math below takes over. */
(() => {
  'use strict';
  const Blau = (window.Blau ??= {});

  const hex = bytes => Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
  const bytes = text => new TextEncoder().encode(text);

  /* ---------- SHA-256 in plain JavaScript ---------- */
  const K = new Uint32Array(64);
  const START = new Uint32Array(8);
  const fraction = x => ((x - Math.floor(x)) * 2 ** 32) >>> 0;
  for (let n = 2, found = 0; found < 64; n++) {
    let prime = true;
    for (let d = 2; d * d <= n; d++) if (n % d === 0) prime = false;
    if (!prime) continue;
    if (found < 8) START[found] = fraction(n ** (1 / 2));
    K[found++] = fraction(n ** (1 / 3));
  }

  const w = new Uint32Array(64);
  /* Mixes the 16 words in w into state. */
  function mix(state) {
    for (let i = 16; i < 64; i++) {
      const x = w[i - 15];
      const y = w[i - 2];
      const s0 = ((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3);
      const s1 = ((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
    }
    let a = state[0], b = state[1], c = state[2], d = state[3], e = state[4], f = state[5], g = state[6], h = state[7];
    for (let i = 0; i < 64; i++) {
      const s1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const t1 = (h + s1 + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0;
      const s0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const t2 = (s0 + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
    }
    state[0] += a; state[1] += b; state[2] += c; state[3] += d; state[4] += e; state[5] += f; state[6] += g; state[7] += h;
  }

  function digest(message, state = START.slice(), before = 0) {
    const size = message.length;
    const padded = new Uint8Array((((size + 8) >> 6) + 1) << 6);
    padded.set(message);
    padded[size] = 0x80;
    const view = new DataView(padded.buffer);
    view.setUint32(padded.length - 4, (size + before) * 8);
    for (let at = 0; at < padded.length; at += 64) {
      for (let i = 0; i < 16; i++) w[i] = view.getUint32(at + i * 4);
      mix(state);
    }
    return state;
  }
  const toBytes = words => {
    const out = new Uint8Array(words.length * 4);
    const view = new DataView(out.buffer);
    words.forEach((word, i) => view.setUint32(i * 4, word));
    return out;
  };

  /* First 32 bytes of PBKDF2. The two HMAC keys are mixed once and reused, which is most of the speed. */
  function derive(password, salt, rounds) {
    const key = new Uint8Array(64);
    key.set(password.length > 64 ? toBytes(digest(password)) : password);
    const pad = value => {
      const state = START.slice();
      const view = new DataView(key.map(b => b ^ value).buffer);
      for (let i = 0; i < 16; i++) w[i] = view.getUint32(i * 4);
      mix(state);
      return state;
    };
    const inner = pad(0x36);
    const outer = pad(0x5c);
    const again = (state, words) => {
      w.set(words);
      w[8] = 0x80000000;
      w.fill(0, 9, 15);
      w[15] = 768; // bits: one 64-byte key block and 32 bytes of data
      mix(state);
      return state;
    };
    const first = new Uint8Array(salt.length + 4);
    first.set(salt);
    first[salt.length + 3] = 1;
    let u = again(outer.slice(), digest(first, inner.slice(), 64));
    const out = u.slice();
    for (let round = 1; round < rounds; round++) {
      u = again(outer.slice(), again(inner.slice(), u));
      for (let i = 0; i < 8; i++) out[i] ^= u[i];
    }
    return toBytes(out);
  }

  Blau.hash = {
    ROUNDS: 100000,
    plain: (password, salt, rounds) => hex(derive(bytes(password), bytes(salt), rounds)),
    async password(password, salt, rounds) {
      if (!window.crypto?.subtle) return Blau.hash.plain(password, salt, rounds);
      const key = await crypto.subtle.importKey('raw', bytes(password), 'PBKDF2', false, ['deriveBits']);
      return hex(new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: bytes(salt), iterations: rounds }, key, 256)));
    },
    /* Random text without look-alike characters. */
    random(length, alphabet = 'ACDEFGHJKLMNPQRTUVWXY34679') {
      let out = '';
      while (out.length < length) {
        for (const byte of crypto.getRandomValues(new Uint8Array(length * 2))) {
          // Bytes past the last full alphabet would favor its first letters, so they are skipped.
          if (byte < 256 - (256 % alphabet.length) && out.length < length) out += alphabet[byte % alphabet.length];
        }
      }
      return out;
    },
  };
})();
