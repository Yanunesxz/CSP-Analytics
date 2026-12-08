// Copia para public/ocr os arquivos da leitura de foto (tesseract.js) que o navegador baixa só quando alguém envia
// uma foto ou um print no Contas a Pagar (decisão 0056): o worker, o núcleo em WebAssembly e o português. Servidos
// pelo próprio site, sem CDN de fora. Roda antes do dev e do build; public/ocr não vai para o Git.
import { copyFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const destino = new URL('../public/ocr/', import.meta.url).pathname;
mkdirSync(destino, { recursive: true });

const tesseract = dirname(require.resolve('tesseract.js/package.json'));
const nucleo = dirname(createRequire(join(tesseract, 'package.json')).resolve('tesseract.js-core/package.json'));
const portugues = dirname(require.resolve('@tesseract.js-data/por/package.json'));

const arquivos = [
  [join(tesseract, 'dist', 'worker.min.js'), 'worker.min.js'],
  ...['', '-simd', '-relaxedsimd'].map((v) => [
    join(nucleo, `tesseract-core${v}-lstm.wasm.js`),
    `tesseract-core${v}-lstm.wasm.js`,
  ]),
  [join(portugues, '4.0.0_best_int', 'por.traineddata.gz'), 'por.traineddata.gz'],
];
for (const [de, para] of arquivos) copyFileSync(de, join(destino, para));
console.log(`OCR: ${arquivos.length} arquivos em public/ocr`);
