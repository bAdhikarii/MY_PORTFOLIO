import chromium from '@sparticuz/chromium';
import pw from 'playwright-core';
import fs from 'fs';
import {execSync} from 'child_process';
import zlib from 'zlib';

const bin = './node_modules/@sparticuz/chromium/bin';
fs.mkdirSync('./al', {recursive: true});
for (const f of ['al2023.tar.br', 'al2.tar.br']) {
  if (fs.existsSync(`${bin}/${f}`)) {
    fs.writeFileSync('./al/x.tar', zlib.brotliDecompressSync(fs.readFileSync(`${bin}/${f}`)));
    execSync('tar xf x.tar', {cwd: './al'});
  }
}
process.env.LD_LIBRARY_PATH = execSync("find ./al -name '*.so*' -printf '%h\\n' | sort -u | paste -sd:").toString().trim();

export async function launch() {
  return pw.chromium.launch({
    executablePath: await chromium.executablePath(),
    args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--disable-dev-shm-usage', '--single-process', '--no-zygote'],
    headless: true
  });
}
