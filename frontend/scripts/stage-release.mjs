import { createHash } from 'node:crypto';
import { cp, mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { build } from 'vite';

const [version] = process.argv.slice(2);
if (!version || !/^[0-9]+\.[0-9]+\.[0-9]+(?:[-+][\da-z.-]+)?$/i.test(version)) {
  console.error('用法：npm run stage-release -- 3.2.0');
  process.exitCode = 1;
} else {
  await stage(version);
}

async function stage(version) {
  const target = resolve('.release-artifacts', version);
  const root = dirname(target);
  await mkdir(root, { recursive: true });
  const work = await mkdtemp(join(root, '.stage-'));
  try {
    process.env.INTERNAL_DEBUG = '1';
    await build({ build: { outDir: join(work, 'compiled') } });

    const compiled = join(work, 'compiled');
    const packageRoot = join(work, 'package');
    const publicRoot = join(packageRoot, 'public');
    const supportRoot = join(packageRoot, 'support');
    await mkdir(publicRoot, { recursive: true });
    await mkdir(supportRoot, { recursive: true });

    const publicAssets = [];
    const diagnosticAssets = [];
    const paths = (await readdir(compiled, { recursive: true, withFileTypes: true }))
      .filter(entry => entry.isFile())
      .map(entry => join(entry.parentPath.slice(compiled.length + 1), entry.name))
      .sort();

    const digest = data => createHash('sha256').update(data).digest('hex');
    for (const path of paths) {
      const file = join(compiled, path);
      const data = await readFile(file);
      const entry = { path, bytes: data.length, sha256: digest(data) };
      const isMap = path.endsWith('.map');
      const destination = join(isMap ? supportRoot : publicRoot, path);
      await mkdir(dirname(destination), { recursive: true });
      await cp(file, destination);
      (isMap ? diagnosticAssets : publicAssets).push(entry);
    }

    const buildId = digest(JSON.stringify(publicAssets));
    await writeFile(join(publicRoot, 'release-manifest.json'), JSON.stringify({ version, buildId, files: publicAssets }, null, 2));
    await writeFile(join(supportRoot, 'support-manifest.json'), JSON.stringify({ version, buildId, files: diagnosticAssets }, null, 2));
    await rename(packageRoot, target);
    console.log(`发布版本 ${version}，构建 ${buildId}`);
    console.log(`公开目录 ${basename(target)}/public，共 ${publicAssets.length} 项`);
    console.log(`调试目录 ${basename(target)}/support，共 ${diagnosticAssets.length} 项`);
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}
