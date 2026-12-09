import { describe, expect, it } from 'vitest';
import { hashDoArquivo } from './EnviarComprovante';

describe('hash do comprovante', () => {
  it('é o SHA-256 em hexa: o mesmo arquivo dá o mesmo hash', async () => {
    const a = await hashDoArquivo(new Blob(['abc']));
    expect(a).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    expect(await hashDoArquivo(new Blob(['abc']))).toBe(a);
  });
});
