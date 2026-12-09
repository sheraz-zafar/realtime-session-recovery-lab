import { cp, readFile, mkdir, writeFile } from 'node:fs/promises';
import { stripTypeScriptTypes } from 'node:module';
import { fileURLToPath } from 'node:url';

export async function build(destination = new URL('./dist/', import.meta.url)) {
  const target = fileURLToPath(destination);
  await mkdir(target, { recursive: true });
  for (const name of ['index.html', 'style.css']) await cp(new URL(name, import.meta.url), new URL(name, destination));
  for (const name of ['recovery', 'demo']) {
    const source = await readFile(new URL(name + '.ts', import.meta.url), 'utf8');
    await writeFile(new URL(name + '.js', destination), stripTypeScriptTypes(source));
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) await build();
